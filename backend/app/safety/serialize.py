"""JSON payloads for the safety API. Never invents measurements or loss rates."""

from __future__ import annotations

from dataclasses import asdict
from typing import Any, Dict, Optional

from app.safety.dto import AssetSnapshot, RankedItem, RankedWorklist, SafetyAssessment
from app.safety.scenarios import SCENARIO_TITLES, get_scenario


def _asdict_or_none(value: Any) -> Any:
    if value is None:
        return None
    return asdict(value)


def snapshot_payload(snapshot: AssetSnapshot) -> Dict[str, Any]:
    return {
        "asset_id": snapshot.asset_id,
        "asset_type": snapshot.asset_type,
        "related_assets": [asdict(rel) for rel in snapshot.related_assets],
        "thermal": _asdict_or_none(snapshot.thermal),
        "electrical": _asdict_or_none(snapshot.electrical),
        "arc": _asdict_or_none(snapshot.arc),
        "insulation": _asdict_or_none(snapshot.insulation),
        "ground": _asdict_or_none(snapshot.ground),
        "performance": {
            "power_loss_ratio": snapshot.power_loss_ratio,
            "method": snapshot.power_loss_method,
            "provenance": snapshot.power_loss_provenance,
        },
        "binding_provenance": snapshot.binding_provenance,
        "virtual_bind": snapshot.binding_provenance == "virtual_bind",
        "provenance": {
            "thermal": None if snapshot.thermal is None else snapshot.thermal.provenance,
            "electrical": None if snapshot.electrical is None else snapshot.electrical.provenance,
            "arc": None if snapshot.arc is None else snapshot.arc.provenance,
            "insulation": None if snapshot.insulation is None else snapshot.insulation.provenance,
            "ground": None if snapshot.ground is None else snapshot.ground.provenance,
            "binding": snapshot.binding_provenance,
        },
    }


def assessment_payload(assessment: SafetyAssessment) -> Dict[str, Any]:
    return {
        "asset_id": assessment.asset_id,
        "asset_type": assessment.asset_type,
        "asset_scope": assessment.asset_scope,
        "safety_grade": assessment.safety_grade,
        "info_gap": list(assessment.info_gap),
        "rationale": list(assessment.rationale),
        "recommended_inspections": [asdict(item) for item in assessment.recommended_inspections],
        "performance": {"power_loss_ratio": assessment.power_loss_ratio},
    }


def scenario_detail_payload(scenario_id: str, assessment: SafetyAssessment) -> Dict[str, Any]:
    snapshot = get_scenario(scenario_id)
    return {
        "scenario_id": scenario_id,
        "title": SCENARIO_TITLES[scenario_id],
        "input": snapshot_payload(snapshot),
        "assessment": assessment_payload(assessment),
        "binding_provenance": snapshot.binding_provenance,
        "virtual_bind": snapshot.binding_provenance == "virtual_bind",
    }


def ranked_item_payload(item: RankedItem) -> Dict[str, Any]:
    body: Dict[str, Any] = {
        "scenario_id": item.scenario_id,
        "queue": item.queue,
        "assessment": assessment_payload(item.assessment),
    }
    if item.scenario_id is not None:
        snapshot = get_scenario(item.scenario_id)
        body["input"] = snapshot_payload(snapshot)
        body["virtual_bind"] = snapshot.binding_provenance == "virtual_bind"
        body["binding_provenance"] = snapshot.binding_provenance
    return body


def worklist_payload(
    worklist: RankedWorklist,
    *,
    scenario_ids: Optional[list[str]] = None,
    sampled: bool = False,
    seed: Optional[int] = None,
) -> Dict[str, Any]:
    return {
        "ranked": [ranked_item_payload(item) for item in worklist.ranked],
        "needs_review": [ranked_item_payload(item) for item in worklist.needs_review],
        "policy": worklist.policy,
        "scenario_ids": scenario_ids,
        "sampled": sampled,
        "seed": seed,
    }
