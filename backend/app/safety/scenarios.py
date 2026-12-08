"""Phase 3-B scenario catalog: inputs only, no hardcoded safety grades.

Selecting a scenario loads a frozen snapshot. Random sampling picks from this
catalog and never synthesizes measurements or risk scores.
"""

from __future__ import annotations

import csv
import json
import random
from dataclasses import replace
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Mapping, Sequence, Tuple

from app.safety.dto import (
    ArcObservation,
    AssetSnapshot,
    ChannelObservation,
    ChannelStatus,
    ElectricalObservation,
    RelatedAsset,
    SafetyAssessment,
    ThermalPrediction,
)
from app.safety.evaluate import evaluate_safety
from app.safety.queues import InspectionWorklist, build_worklist_from_snapshots

SCENARIO_IDS: Tuple[str, ...] = (
    "S1",
    "S2",
    "S3",
    "S4",
    "S5",
    "S6",
    "S7",
    "S8",
    "D-OFF",
    "D-HS",
    "D-CM",
    "D-BLOW",
    "D-CR",
    "D-SH",
    "D-VG",
    "D-NA",
    "D-TOP",
    "D-UNC",
    "D-ARC",
    "A-ARC-150N",
    "A-ARC-NEG",
    "B-817",
    "B-2081",
    "B-4662",
    "B-3958",
    "B-6225",
    "B-951",
    "B-945",
    "B-4886",
    "B-3757",
    "B-3773",
    "C-SOIL-OC",
    "C-NA-OC",
)

ARC_WINDOWS_PATH = (
    Path(__file__).resolve().parents[2] / "ml" / "scenarios" / "arc_windows_5.json"
)

# Frozen E0 demo_manifest outputs. Copied as DTO fields so safety never calls Swin.
SWIN_E0_VERSION = "E0_best.pt+conformal_config.json"

_THERMAL = {
    "6957": ThermalPrediction(
        predicted_class="Hot-Spot",
        candidate_set=("Hot-Spot",),
        uncertainty_status="single",
        model_name="swin_tiny_e0",
        model_version=SWIN_E0_VERSION,
        top1_prob=0.8412,
        message="Hot-Spot (확률 84%)",
        provenance="measured",
    ),
    "1471": ThermalPrediction(
        predicted_class="Diode",
        candidate_set=("Diode",),
        uncertainty_status="single",
        model_name="swin_tiny_e0",
        model_version=SWIN_E0_VERSION,
        top1_prob=0.9817,
        message="Diode (확률 98%)",
        provenance="measured",
    ),
    "6795": ThermalPrediction(
        predicted_class="Hot-Spot-Multi",
        candidate_set=("Hot-Spot-Multi", "Hot-Spot"),
        uncertainty_status="top2",
        model_name="swin_tiny_e0",
        model_version=SWIN_E0_VERSION,
        top1_prob=0.6374,
        message="Hot-Spot-Multi 또는 Hot-Spot 중 하나일 가능성이 높습니다. 현장 확인이 필요합니다.",
        provenance="measured",
    ),
    "9085": ThermalPrediction(
        predicted_class="Vegetation",
        candidate_set=("Vegetation", "Cell-Multi"),
        uncertainty_status="top2",
        model_name="swin_tiny_e0",
        model_version=SWIN_E0_VERSION,
        top1_prob=0.2964,
        message="Vegetation 또는 Cell-Multi 중 하나일 가능성이 높습니다. 현장 확인이 필요합니다.",
        provenance="measured",
    ),
    "184": ThermalPrediction(
        predicted_class="Vegetation",
        candidate_set=("Vegetation", "Cell", "No-Anomaly"),
        uncertainty_status="uncertain",
        model_name="swin_tiny_e0",
        model_version=SWIN_E0_VERSION,
        top1_prob=0.312,
        message="판단 보류: Vegetation 또는 Cell 등 여러 유형이 가능합니다. 현장 확인을 권장합니다.",
        provenance="measured",
    ),
    "4057": ThermalPrediction(
        predicted_class="Cell-Multi",
        candidate_set=("Cell-Multi",),
        uncertainty_status="single",
        model_name="swin_tiny_e0",
        model_version=SWIN_E0_VERSION,
        top1_prob=0.9537,
        message="Cell-Multi (확률 95%)",
        provenance="measured",
    ),
    "639": ThermalPrediction(
        predicted_class="No-Anomaly",
        candidate_set=("No-Anomaly",),
        uncertainty_status="single",
        model_name="swin_tiny_e0",
        model_version=SWIN_E0_VERSION,
        top1_prob=0.7479,
        message="No-Anomaly (확률 75%)",
        provenance="measured",
    ),
    "93": ThermalPrediction(
        predicted_class="Offline-Module",
        candidate_set=("Offline-Module",),
        uncertainty_status="single",
        model_name="swin_tiny_e0",
        model_version=SWIN_E0_VERSION,
        top1_prob=0.763,
        message="Offline-Module (확률 76%)",
        provenance="measured",
    ),
}

_NOT_MEASURED_CHANNEL = ChannelObservation(status="not_measured", provenance="simulated")
_NOT_MEASURED_ELECTRICAL = ElectricalObservation(
    pattern="not_measured",
    provenance="simulated",
)


SCENARIO_TITLES: Mapping[str, str] = {
    "S1": "회로 아크 양성 + 패널 열화상 가상 결합",
    "S2": "같은 조건 아크 음성 대조",
    "S3": "개방회로 전기 + Diode 열화상",
    "S4": "단락 전기 패턴",
    "S5": "열화상 차광 후보 + 전기 Shading",
    "S6": "CP 판단 보류, 기타 센서 없음",
    "S7": "합성 절연 불합격",
    "S8": "열화상 AI 정상 vs 전기 Open Circuit",
    "D-OFF": "시연: Offline-Module single",
    "D-HS": "시연: Hot-Spot single",
    "D-CM": "시연: Cell-Multi single",
    "D-BLOW": "시연: Soiling single + 개방회로 가상 결합",
    "D-CR": "시연: Cracking single",
    "D-SH": "시연: Shadowing single",
    "D-VG": "시연: Vegetation single",
    "D-NA": "시연: No-Anomaly single + 개방회로 가상 결합",
    "D-TOP": "시연: CP top2",
    "D-UNC": "시연: CP uncertain",
    "D-ARC": "시연: 회로 아크 양성",
    "A-ARC-150N": "아크 실험 레이블 양성, 150 nF",
    "A-ARC-NEG": "아크 실험 레이블 음성, 전류 범위 조건",
    "B-817": "저장 추론: Offline-Module / No-Anomaly",
    "B-2081": "저장 추론: Diode / Hot-Spot",
    "B-4662": "저장 추론: Cell-Multi / Cell",
    "B-3958": "저장 추론: Cell-Multi / Cell / Vegetation",
    "B-6225": "추가 추론: Cell single",
    "B-951": "추가 추론: Diode-Multi single",
    "B-945": "추가 추론: Diode-Multi single",
    "B-4886": "Validation 상위 쌍: Cell / Vegetation",
    "B-3757": "Validation 상위 쌍: Cracking / Cell-Multi",
    "B-3773": "Validation 상위 쌍: Vegetation / Cell-Multi",
    "C-SOIL-OC": "Soiling single과 다른 날짜의 개방회로 가상 결합",
    "C-NA-OC": "No-Anomaly 예측과 다른 날짜의 개방회로 가상 결합",
}

EXTRA_INFERENCE_PATH = (
    Path(__file__).resolve().parents[2] / "ml" / "scenarios" / "demo_extra_inference.json"
)
MANIFEST_PATH = (
    Path(__file__).resolve().parents[2] / "ml" / "solarops_model" / "demo_manifest.csv"
)
DS226_ROWS_PATH = (
    Path(__file__).resolve().parents[2] / "ml" / "scenarios" / "ds226_rows.json"
)

THERMAL_IMAGE_URLS: Mapping[str, str] = {
    "S3": "/demo-gallery/1471.jpg",
    "S4": "/demo-gallery/6795.jpg",
    "S5": "/demo-gallery/9085.jpg",
    "S6": "/demo-gallery/184.jpg",
    "S8": "/demo-gallery/639.jpg",
    "D-OFF": "/demo-gallery/93.jpg",
    "D-HS": "/demo-gallery/6957.jpg",
    "D-CM": "/demo-gallery/4057.jpg",
    "D-BLOW": "/legacy-gallery/8251_Soiling.jpg",
    "D-CR": "/legacy-gallery/7655_Cracking.jpg",
    "D-SH": "/legacy-gallery/2694_Shadowing.jpg",
    "D-VG": "/legacy-gallery/8482_Vegetation.jpg",
    "D-NA": "/demo-gallery/639.jpg",
    "D-TOP": "/demo-gallery/9085.jpg",
    "D-UNC": "/demo-gallery/184.jpg",
    "B-817": "/demo-gallery/817.jpg",
    "B-2081": "/demo-gallery/2081.jpg",
    "B-4662": "/demo-gallery/4662.jpg",
    "B-3958": "/demo-gallery/3958.jpg",
    "B-6225": "/legacy-gallery/6225_Cell.jpg",
    "B-951": "/legacy-gallery/951_Diode-Multi.jpg",
    "B-945": "/legacy-gallery/945_Diode-Multi_UNKNOWN.jpg",
    "B-4886": "/legacy-gallery/4886.jpg",
    "B-3757": "/legacy-gallery/3757.jpg",
    "B-3773": "/legacy-gallery/3773.jpg",
    "C-SOIL-OC": "/legacy-gallery/8251_Soiling.jpg",
    "C-NA-OC": "/demo-gallery/639.jpg",
}

# Thematic sites are disjoint. Priority Demo is their union, each id once.
DEMO_SITE_SCENARIOS = {
    "daejeon-a": (
        "S1",
        "A-ARC-150N",
        "S7",
        "S3",
        "S4",
        "S5",
        "S2",
        "A-ARC-NEG",
    ),
    "daejeon-b": (
        "D-CM",
        "D-VG",
        "B-817",
        "B-2081",
        "B-4662",
        "B-3958",
        "S6",
        "B-6225",
        "B-951",
        "B-945",
        "B-4886",
        "B-3757",
        "B-3773",
    ),
    "daejeon-c": (
        "C-SOIL-OC",
        "C-NA-OC",
        "D-CR",
        "D-OFF",
        "D-HS",
        "D-SH",
    ),
}
DEMO_SITE_SCENARIOS["priority-demo"] = (
    DEMO_SITE_SCENARIOS["daejeon-a"]
    + DEMO_SITE_SCENARIOS["daejeon-b"]
    + DEMO_SITE_SCENARIOS["daejeon-c"]
)


@lru_cache(maxsize=1)
def _arc_file() -> dict:
    return json.loads(ARC_WINDOWS_PATH.read_text(encoding="utf-8"))


def load_arc_window(window_id: str) -> dict:
    for window in _arc_file()["windows"]:
        if window["window_id"] == window_id:
            return window
    raise KeyError(f"unknown arc window_id: {window_id}")


def arc_from_window(window_id: str) -> ArcObservation:
    window = load_arc_window(window_id)
    target = float(window["Target"])
    status: ChannelStatus
    if target == 1.0:
        status = "positive"
    elif target == 0.0:
        status = "negative"
    else:
        status = "unknown"
    return ArcObservation(
        status=status,
        provenance="lab_label",
        window_id=window["window_id"],
        source_row=int(window["source_row_number_1based"]),
        group=window["Group"],
        target=target,
        scope="circuit",
    )


def _open_circuit_ds226() -> ElectricalObservation:
    return ElectricalObservation(
        pattern="open_circuit",
        provenance="measured",
        source_row=116643,
        current_a=0.0687499999999996,
        voltage_v=18.78,
        irradiance=792.0,
        temperature_c=45.0,
        power_w=1.2911249999999925,
        label_text="Open Circuit",
    )


def _short_circuit_ds226() -> ElectricalObservation:
    return ElectricalObservation(
        pattern="short_circuit",
        provenance="measured",
        source_row=150905,
        current_a=7.75,
        voltage_v=0.00375,
        irradiance=746.0003748418835,
        temperature_c=39.8727094567983,
        power_w=-0.07783124999999999,
        current_clipped=True,
        negative_power=True,
        label_text="Short Circuit",
    )


def _shading_ds226() -> ElectricalObservation:
    return ElectricalObservation(
        pattern="shading",
        provenance="measured",
        source_row=15402,
        current_a=0.0631249999999994,
        voltage_v=12.6534375,
        irradiance=793.0,
        temperature_c=38.208275823804286,
        power_w=0.7987482421874925,
        label_text="Shading",
    )


def _extra_thermal(filename: str) -> ThermalPrediction:
    payload = json.loads(EXTRA_INFERENCE_PATH.read_text(encoding="utf-8"))
    row = next(item for item in payload["images"] if item["file"] == filename)
    return ThermalPrediction(
        predicted_class=row["top1"],
        candidate_set=tuple(row["candidate_set"]),
        uncertainty_status=row["display"],
        model_name="swin_tiny_e0",
        model_version=SWIN_E0_VERSION,
        top1_prob=float(row["top1_prob"]),
        message=row["message"],
        provenance="measured",
    )


@lru_cache(maxsize=1)
def _manifest_rows() -> Tuple[dict, ...]:
    with MANIFEST_PATH.open(encoding="utf-8-sig", newline="") as handle:
        return tuple(csv.DictReader(handle))


def _manifest_thermal(image_id: str) -> ThermalPrediction:
    """Stored demo_manifest.csv row. Does not call the model again."""

    row = next(item for item in _manifest_rows() if item["image_id"] == image_id)
    classes = tuple(part for part in row["candidate_set"].split("|") if part)
    status = row["display"]
    top1 = row["top1"]
    second = classes[1] if len(classes) > 1 else top1
    probability = float(row["top1_prob"])
    if status == "single":
        message = f"{top1} (확률 {probability:.0%})"
    elif status == "top2":
        message = f"{top1} 또는 {second} 중 하나일 가능성이 높습니다. 현장 확인이 필요합니다."
    else:
        message = f"판단 보류: {top1} 또는 {second} 등 여러 유형이 가능합니다. 현장 확인을 권장합니다."
    return ThermalPrediction(
        predicted_class=top1,
        candidate_set=classes,
        uncertainty_status=status,  # type: ignore[arg-type]
        model_name="swin_tiny_e0",
        model_version=SWIN_E0_VERSION,
        top1_prob=probability,
        message=message,
        provenance="measured",
    )


def _ds226_row(source_row: int) -> ElectricalObservation:
    payload = json.loads(DS226_ROWS_PATH.read_text(encoding="utf-8"))
    row = next(item for item in payload["rows"] if item["source_row"] == source_row)
    return ElectricalObservation(
        pattern=row["pattern"],
        provenance="measured",
        source_row=int(row["source_row"]),
        current_a=float(row["current_a"]),
        voltage_v=float(row["voltage_v"]),
        irradiance=float(row["irradiance"]),
        temperature_c=float(row["temperature_c"]),
        power_w=float(row["power_w"]),
        current_clipped=bool(row["current_clipped"]),
        negative_power=bool(row["negative_power"]),
        label_text=row["label_s1"],
    )


def _arc_circuit(asset_id: str, window_id: str) -> AssetSnapshot:
    return AssetSnapshot(
        asset_id=asset_id,
        asset_type="circuit",
        related_assets=(),
        thermal=None,
        electrical=_NOT_MEASURED_ELECTRICAL,
        arc=arc_from_window(window_id),
        insulation=_NOT_MEASURED_CHANNEL,
        ground=_NOT_MEASURED_CHANNEL,
        power_loss_ratio=None,
        binding_provenance="measured",
    )


def _panel(
    asset_id: str,
    thermal: ThermalPrediction,
    *,
    electrical: ElectricalObservation | None = None,
    binding: str = "measured",
    related: Tuple[RelatedAsset, ...] = (),
) -> AssetSnapshot:
    return AssetSnapshot(
        asset_id=asset_id,
        asset_type="panel",
        related_assets=related,
        thermal=thermal,
        electrical=electrical or _NOT_MEASURED_ELECTRICAL,
        arc=None,
        insulation=_NOT_MEASURED_CHANNEL,
        ground=_NOT_MEASURED_CHANNEL,
        power_loss_ratio=None,
        binding_provenance=binding,  # type: ignore[arg-type]
    )


def _demo_snapshots() -> Dict[str, AssetSnapshot]:
    """Priority-demo inputs. Predictions are stored E0 outputs, not hand labels."""

    open_circuit = replace(_open_circuit_ds226(), provenance="virtual_bind")
    ds226 = (
        RelatedAsset(
            asset_id="panel:DS226-S1",
            relation="virtual_bind",
            provenance="virtual_bind",
        ),
    )
    return {
        "D-OFF": _panel("panel:PV-93", _THERMAL["93"]),
        "D-HS": _panel("panel:PV-6957", _THERMAL["6957"]),
        "D-CM": _panel("panel:PV-4057", _THERMAL["4057"]),
        "D-BLOW": _panel(
            "panel:PV-8251",
            _extra_thermal("8251_Soiling.jpg"),
            electrical=open_circuit,
            binding="virtual_bind",
            related=ds226,
        ),
        "D-CR": _panel("panel:PV-7655", _extra_thermal("7655_Cracking.jpg")),
        "D-SH": _panel("panel:PV-2694", _extra_thermal("2694_Shadowing.jpg")),
        "D-VG": _panel("panel:PV-8482", _extra_thermal("8482_Vegetation.jpg")),
        "D-NA": _panel(
            "panel:PV-639-demo",
            _THERMAL["639"],
            electrical=open_circuit,
            binding="virtual_bind",
            related=ds226,
        ),
        "D-TOP": _panel("panel:PV-9085-demo", _THERMAL["9085"]),
        "D-UNC": _panel("panel:PV-184-demo", _THERMAL["184"]),
        "D-ARC": AssetSnapshot(
            asset_id="circuit:DEMO-ARC",
            asset_type="circuit",
            related_assets=(),
            thermal=None,
            electrical=_NOT_MEASURED_ELECTRICAL,
            arc=arc_from_window("arc_41770_I1_600V_9A_10uF_target1"),
            insulation=_NOT_MEASURED_CHANNEL,
            ground=_NOT_MEASURED_CHANNEL,
            power_loss_ratio=None,
            binding_provenance="virtual_bind",
        ),
    }


def _build_catalog() -> Dict[str, AssetSnapshot]:
    return {
        "S1": AssetSnapshot(
            asset_id="circuit:I1-600V-9A-10uF",
            asset_type="circuit",
            related_assets=(
                RelatedAsset(
                    asset_id="panel:PV-6957",
                    relation="virtual_bind",
                    provenance="virtual_bind",
                ),
            ),
            thermal=None,
            electrical=_NOT_MEASURED_ELECTRICAL,
            arc=arc_from_window("arc_41770_I1_600V_9A_10uF_target1"),
            insulation=_NOT_MEASURED_CHANNEL,
            ground=_NOT_MEASURED_CHANNEL,
            power_loss_ratio=None,
            binding_provenance="virtual_bind",
        ),
        "S2": AssetSnapshot(
            asset_id="circuit:I1-600V-9A-10uF-ctrl",
            asset_type="circuit",
            related_assets=(),
            thermal=None,
            electrical=_NOT_MEASURED_ELECTRICAL,
            arc=arc_from_window("arc_42434_I1_600V_9A_10uF_target0"),
            insulation=_NOT_MEASURED_CHANNEL,
            ground=_NOT_MEASURED_CHANNEL,
            power_loss_ratio=None,
            binding_provenance="measured",
        ),
        "S3": AssetSnapshot(
            asset_id="panel:PV-1471",
            asset_type="panel",
            related_assets=(
                RelatedAsset(
                    asset_id="panel:DS226-S1",
                    relation="virtual_bind",
                    provenance="virtual_bind",
                ),
            ),
            thermal=_THERMAL["1471"],
            electrical=replace(_open_circuit_ds226(), provenance="virtual_bind"),
            arc=None,
            insulation=_NOT_MEASURED_CHANNEL,
            ground=_NOT_MEASURED_CHANNEL,
            power_loss_ratio=None,
            binding_provenance="virtual_bind",
        ),
        "S4": AssetSnapshot(
            asset_id="panel:DS226-S1",
            asset_type="panel",
            related_assets=(
                RelatedAsset(
                    asset_id="panel:PV-6795",
                    relation="virtual_bind",
                    provenance="virtual_bind",
                ),
            ),
            thermal=_THERMAL["6795"],
            electrical=_short_circuit_ds226(),
            arc=None,
            insulation=_NOT_MEASURED_CHANNEL,
            ground=_NOT_MEASURED_CHANNEL,
            power_loss_ratio=None,
            binding_provenance="virtual_bind",
        ),
        "S5": AssetSnapshot(
            asset_id="panel:PV-9085",
            asset_type="panel",
            related_assets=(
                RelatedAsset(
                    asset_id="panel:DS226-S1",
                    relation="virtual_bind",
                    provenance="virtual_bind",
                ),
            ),
            thermal=_THERMAL["9085"],
            electrical=replace(_shading_ds226(), provenance="virtual_bind"),
            arc=None,
            insulation=_NOT_MEASURED_CHANNEL,
            ground=_NOT_MEASURED_CHANNEL,
            power_loss_ratio=None,
            binding_provenance="virtual_bind",
        ),
        "S6": AssetSnapshot(
            asset_id="panel:PV-184",
            asset_type="panel",
            related_assets=(),
            thermal=_THERMAL["184"],
            electrical=_NOT_MEASURED_ELECTRICAL,
            arc=None,
            insulation=_NOT_MEASURED_CHANNEL,
            ground=_NOT_MEASURED_CHANNEL,
            power_loss_ratio=None,
            binding_provenance="measured",
        ),
        "S7": AssetSnapshot(
            asset_id="circuit:SIM-INSULATION",
            asset_type="circuit",
            related_assets=(
                RelatedAsset(
                    asset_id="panel:PV-4057",
                    relation="virtual_bind",
                    provenance="virtual_bind",
                ),
            ),
            thermal=None,
            electrical=_NOT_MEASURED_ELECTRICAL,
            arc=None,
            insulation=ChannelObservation(status="positive", provenance="simulated"),
            ground=_NOT_MEASURED_CHANNEL,
            power_loss_ratio=None,
            binding_provenance="virtual_bind",
        ),
        "S8": AssetSnapshot(
            asset_id="panel:PV-639",
            asset_type="panel",
            related_assets=(
                RelatedAsset(
                    asset_id="panel:DS226-S1",
                    relation="virtual_bind",
                    provenance="virtual_bind",
                ),
            ),
            thermal=_THERMAL["639"],
            electrical=replace(_open_circuit_ds226(), provenance="virtual_bind"),
            arc=None,
            insulation=_NOT_MEASURED_CHANNEL,
            ground=_NOT_MEASURED_CHANNEL,
            power_loss_ratio=None,
            binding_provenance="virtual_bind",
        ),
        **_demo_snapshots(),
        **_presentation_snapshots(),
    }


def _presentation_snapshots() -> Dict[str, AssetSnapshot]:
    """Added demonstration inputs. S1–S8 and the original D-* snapshots stay unchanged."""

    ds226 = (
        RelatedAsset(
            asset_id="panel:DS226-S1",
            relation="virtual_bind",
            provenance="virtual_bind",
        ),
    )
    return {
        "A-ARC-150N": _arc_circuit(
            "circuit:I1-600V-9A-150nF",
            "arc_43735_I1_600V_9A_150nF_target1",
        ),
        "A-ARC-NEG": _arc_circuit(
            "circuit:I1-600V-3Ato15A-10uF",
            "arc_75036_I1_600V_3Ato15A_10uF_target0",
        ),
        "B-817": _panel("panel:PV-817", _manifest_thermal("817")),
        "B-2081": _panel("panel:PV-2081", _manifest_thermal("2081")),
        "B-4662": _panel("panel:PV-4662", _manifest_thermal("4662")),
        "B-3958": _panel("panel:PV-3958", _manifest_thermal("3958")),
        "B-6225": _panel("panel:PV-6225", _extra_thermal("6225_Cell.jpg")),
        "B-951": _panel("panel:PV-951", _extra_thermal("951_Diode-Multi.jpg")),
        "B-945": _panel("panel:PV-945", _extra_thermal("945_Diode-Multi_UNKNOWN.jpg")),
        "B-4886": _panel("panel:PV-4886", _extra_thermal("4886.jpg")),
        "B-3757": _panel("panel:PV-3757", _extra_thermal("3757.jpg")),
        "B-3773": _panel("panel:PV-3773", _extra_thermal("3773.jpg")),
        "C-SOIL-OC": _panel(
            "panel:PV-8251-oc",
            _extra_thermal("8251_Soiling.jpg"),
            electrical=replace(_ds226_row(45212), provenance="virtual_bind"),
            binding="virtual_bind",
            related=ds226,
        ),
        "C-NA-OC": _panel(
            "panel:PV-639-oc",
            _THERMAL["639"],
            electrical=replace(_ds226_row(76949), provenance="virtual_bind"),
            binding="virtual_bind",
            related=ds226,
        ),
    }


@lru_cache(maxsize=1)
def catalog() -> Dict[str, AssetSnapshot]:
    return _build_catalog()


def list_scenario_ids() -> Tuple[str, ...]:
    return SCENARIO_IDS


def get_scenario(scenario_id: str) -> AssetSnapshot:
    if scenario_id not in catalog():
        raise KeyError(f"unknown scenario_id: {scenario_id}")
    return catalog()[scenario_id]


def evaluate_scenario(scenario_id: str) -> SafetyAssessment:
    return evaluate_safety(get_scenario(scenario_id))


def sample_scenario_ids(k: int, *, seed: int) -> List[str]:
    """Pick k pre-validated scenarios. Does not generate measurements."""

    if k < 0:
        raise ValueError("k must be >= 0")
    ids = list(SCENARIO_IDS)
    if k > len(ids):
        raise ValueError("cannot invent scenarios; k must be <= catalog size")
    return random.Random(seed).sample(ids, k)


def compose_worklist(scenario_ids: Sequence[str]) -> InspectionWorklist:
    unknown = [sid for sid in scenario_ids if sid not in catalog()]
    if unknown:
        raise KeyError(f"unknown scenario_id(s): {unknown}")
    return build_worklist_from_snapshots([(sid, get_scenario(sid)) for sid in scenario_ids])


def sample_worklist(k: int, *, seed: int) -> InspectionWorklist:
    return compose_worklist(sample_scenario_ids(k, seed=seed))
