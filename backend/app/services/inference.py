"""Run the frozen E0 Swin-Tiny + conformal predictor. Do not retrain or retune."""

from __future__ import annotations

import csv
import sys
from functools import lru_cache
from pathlib import Path
from typing import Any

ML_ROOT = Path(__file__).resolve().parents[2] / "ml"
PKG_DIR = ML_ROOT / "solarops_model"
GALLERY_DIR = PKG_DIR / "demo_images"
MANIFEST_PATH = PKG_DIR / "demo_manifest.csv"

if str(PKG_DIR) not in sys.path:
    sys.path.insert(0, str(PKG_DIR))


def reliability_tier(display: str) -> str:
    return "high" if display == "single" else "screening_only"


@lru_cache(maxsize=1)
def _predictor():
    from solarops_infer import SolarOpsPredictor

    return SolarOpsPredictor(str(PKG_DIR))


def _manifest_fallback(image_path: Path) -> dict[str, Any] | None:
    if not MANIFEST_PATH.exists():
        return None
    image_id = image_path.stem
    with MANIFEST_PATH.open(encoding="utf-8-sig") as handle:
        for row in csv.DictReader(handle):
            if str(row["image_id"]) != image_id:
                continue
            candidates = [part for part in row["candidate_set"].split("|") if part]
            display = row["display"]
            top1 = row["top1"]
            top1_prob = float(row["top1_prob"])
            shown = candidates[:1] if display == "single" else candidates[:2]
            if display == "single":
                message = f"{shown[0]} (확률 {top1_prob:.0%})"
            elif display == "top2":
                message = (
                    f"{shown[0]} 또는 {shown[1]} 중 하나일 가능성이 높습니다. "
                    "현장 확인이 필요합니다."
                )
            else:
                message = (
                    f"판단 보류: {shown[0]} 또는 {shown[1]} 등 여러 유형이 가능합니다. "
                    "현장 확인을 권장합니다."
                )
            return {
                "predicted_class": top1,
                "confidence": top1_prob,
                "top1": top1,
                "top1_prob": top1_prob,
                "candidate_set": candidates,
                "set_size": int(row["set_size"]),
                "display": display,
                "shown_candidates": shown,
                "message": message,
                "reliability_tier": reliability_tier(display),
                "inference_model": "E0_swin_tiny",
                "inference_source": "demo_manifest",
            }
    return None


def infer_image(image_path: str | Path, *, unknown: bool = False) -> dict[str, Any]:
    del unknown  # conformal display replaces the old LCO/AE unknown path
    path = Path(image_path)
    try:
        result = _predictor().predict([str(path)])[0]
        return {
            "predicted_class": result["top1"],
            "confidence": result["top1_prob"],
            "top1": result["top1"],
            "top1_prob": result["top1_prob"],
            "candidate_set": result["candidate_set"],
            "set_size": result["set_size"],
            "display": result["display"],
            "shown_candidates": result["shown_candidates"],
            "message": result["message"],
            "priority_raptormaps": result.get("priority"),
            "probs": result.get("probs"),
            "reliability_tier": reliability_tier(result["display"]),
            "inference_model": "E0_swin_tiny",
            "inference_source": "torch",
        }
    except Exception:
        fallback = _manifest_fallback(path)
        if fallback is None:
            raise
        return fallback
