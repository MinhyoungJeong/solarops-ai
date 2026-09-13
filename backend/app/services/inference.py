"""Load the trained CNN / LCO-CNN / AutoEncoder and score one thermal image."""

from __future__ import annotations

import json
import tempfile
import zipfile
from functools import lru_cache
from pathlib import Path
from typing import Any

ML_ROOT = Path(__file__).resolve().parents[2] / "ml"
MODELS_DIR = ML_ROOT / "models"
GALLERY_DIR = ML_ROOT / "demo_gallery"
CANDIDATES_PATH = GALLERY_DIR / "demo_gallery_candidates.json"
UNKNOWN_PATH = GALLERY_DIR / "unknown_anomaly_candidate.json"

HIGH_RELIABILITY = {"Diode", "Diode-Multi", "Cracking", "No-Anomaly"}

CNN_CLASSES = [
    "Cell",
    "Cell-Multi",
    "Cracking",
    "Diode",
    "Diode-Multi",
    "Hot-Spot",
    "Hot-Spot-Multi",
    "No-Anomaly",
    "Offline-Module",
    "Shadowing",
    "Soiling",
    "Vegetation",
]
LCO_CLASSES = [name for name in CNN_CLASSES if name not in {"Soiling", "Diode-Multi"}]


def reliability_tier(predicted_class: str, *, unknown: bool = False) -> str:
    if unknown:
        return "screening_only"
    return "high" if predicted_class in HIGH_RELIABILITY else "screening_only"


def _threshold() -> float:
    path = MODELS_DIR / "threshold.json"
    if path.exists():
        return float(json.loads(path.read_text())["autoencoder_threshold"])
    return float(json.loads(UNKNOWN_PATH.read_text())["autoencoder_threshold"])


def load_thermal_array(image_path: Path):
    import numpy as np
    from PIL import Image

    with Image.open(image_path) as image:
        array = np.array(image.convert("L"), dtype=np.float32) / 255.0
    if array.shape != (40, 24):
        array = np.array(
            Image.fromarray((array * 255).astype(np.uint8)).resize((24, 40)),
            dtype=np.float32,
        ) / 255.0
    return array[..., np.newaxis]


_UNSUPPORTED_CONFIG_KEYS = {
    "input_axes",
    "output_axes",
    "renorm",
    "renorm_clipping",
    "renorm_momentum",
    "quantization_config",
}


def _sanitize_keras_config(node: Any) -> Any:
    if isinstance(node, dict):
        return {
            key: _sanitize_keras_config(value)
            for key, value in node.items()
            if key not in _UNSUPPORTED_CONFIG_KEYS
        }
    if isinstance(node, list):
        return [_sanitize_keras_config(item) for item in node]
    return node


def _compat_keras_path(src: Path) -> Path:
    dest = Path(tempfile.mkdtemp(prefix="solarops-keras-")) / src.name
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dest, "w") as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            name = item.filename.rsplit("/", 1)[-1]
            if name == "config.json":
                data = json.dumps(_sanitize_keras_config(json.loads(data))).encode()
            zout.writestr(item, data)
    return dest


@lru_cache(maxsize=1)
def _load_models():
    from tensorflow import keras

    return {
        "cnn": keras.models.load_model(
            _compat_keras_path(MODELS_DIR / "baseline_cnn_v2.keras"), compile=False
        ),
        "lco": keras.models.load_model(
            _compat_keras_path(MODELS_DIR / "lco_cnn.keras"), compile=False
        ),
        "ae": keras.models.load_model(
            _compat_keras_path(MODELS_DIR / "autoencoder_small.keras"), compile=False
        ),
        "threshold": _threshold(),
    }


_KERAS_UNAVAILABLE = False


def _models_or_raise():
    global _KERAS_UNAVAILABLE
    if _KERAS_UNAVAILABLE:
        raise RuntimeError("keras models unavailable")
    try:
        return _load_models()
    except Exception:
        _KERAS_UNAVAILABLE = True
        raise


def _json_fallback(image_stem: str, unknown: bool) -> dict[str, Any] | None:
    if unknown:
        raw = json.loads(UNKNOWN_PATH.read_text())
        predicted = raw["lco_cnn_prediction"]
        return {
            "predicted_class": predicted,
            "confidence": float(raw["lco_cnn_confidence"]),
            "reconstruction_error": float(raw["autoencoder_reconstruction_error"]),
            "is_anomaly_flagged": bool(raw["autoencoder_flagged_anomalous"]),
            "reliability_tier": reliability_tier(predicted, unknown=True),
            "inference_model": "lco_cnn",
            "inference_source": "cached_json",
        }

    candidates = json.loads(CANDIDATES_PATH.read_text())
    image_id = image_stem.split("_")[0]
    for row in candidates.values():
        if str(row["image_id"]) == image_id:
            predicted = row["predicted_class"]
            return {
                "predicted_class": predicted,
                "confidence": float(row["confidence"]),
                "reconstruction_error": float(row["reconstruction_error"]),
                "is_anomaly_flagged": bool(row["is_anomaly_flagged"]),
                "reliability_tier": row["reliability_tier"],
                "inference_model": "baseline_cnn_v2",
                "inference_source": "cached_json",
            }
    return None


def infer_image(image_path: str | Path, *, unknown: bool = False) -> dict[str, Any]:
    path = Path(image_path)
    try:
        import numpy as np

        bundle = _models_or_raise()
        x = load_thermal_array(path)[np.newaxis, ...]
        names = LCO_CLASSES if unknown else CNN_CLASSES
        model = bundle["lco"] if unknown else bundle["cnn"]
        probs = model.predict(x, verbose=0)[0]
        idx = int(np.argmax(probs))
        predicted = names[idx]
        recon = bundle["ae"].predict(x, verbose=0)
        mse = float(np.mean((x - recon) ** 2))
        return {
            "predicted_class": predicted,
            "confidence": float(probs[idx]),
            "reconstruction_error": mse,
            "is_anomaly_flagged": mse > bundle["threshold"],
            "reliability_tier": reliability_tier(predicted, unknown=unknown),
            "inference_model": "lco_cnn" if unknown else "baseline_cnn_v2",
            "inference_source": "keras",
        }
    except Exception:
        fallback = _json_fallback(path.stem, unknown)
        if fallback is None:
            raise
        return fallback
