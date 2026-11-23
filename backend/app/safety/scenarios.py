"""Phase 3-B scenario catalog: inputs only, no hardcoded safety grades.

Selecting a scenario loads a frozen snapshot. Random sampling picks from this
catalog and never synthesizes measurements or risk scores.
"""

from __future__ import annotations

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
from app.safety.rank import RankedWorklist, rank_inspections

SCENARIO_IDS: Tuple[str, ...] = ("S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8")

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
}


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


def compose_worklist(scenario_ids: Sequence[str]) -> RankedWorklist:
    unknown = [sid for sid in scenario_ids if sid not in catalog()]
    if unknown:
        raise KeyError(f"unknown scenario_id(s): {unknown}")
    assessments = [evaluate_scenario(sid) for sid in scenario_ids]
    return rank_inspections(assessments, scenario_ids=list(scenario_ids))


def sample_worklist(k: int, *, seed: int) -> RankedWorklist:
    return compose_worklist(sample_scenario_ids(k, seed=seed))
