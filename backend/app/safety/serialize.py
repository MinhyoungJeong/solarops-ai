"""JSON payloads for the safety API. Never invents measurements or loss rates."""

from __future__ import annotations

from dataclasses import asdict
from typing import Any, Dict, Optional

from app.safety.dto import AssetSnapshot, SafetyAssessment
from app.safety.confirmations import confirmation_view
from app.safety.work_status import work_status_for
from app.safety.queues import InspectionWorklist, WorkItem, references_for, why_for
from app.safety.scenarios import SCENARIO_TITLES, THERMAL_IMAGE_URLS, get_scenario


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


def work_item_payload(item: WorkItem) -> Dict[str, Any]:
    thermal = item.snapshot.thermal
    return {
        "scenario_id": item.scenario_id,
        "asset_id": item.snapshot.asset_id,
        "asset_type": item.snapshot.asset_type,
        "asset_scope": item.assessment.asset_scope,
        "safety_grade": item.assessment.safety_grade,
        "cp_status": None if thermal is None else thermal.uncertainty_status,
        "predicted_class": None if thermal is None else thermal.predicted_class,
        "candidate_set": [] if thermal is None else list(thermal.candidate_set),
        "top1_prob": None if thermal is None else thermal.top1_prob,
        "inspection_priority": item.inspection_priority,
        "priority_status": item.priority_status,
        "priority_rule_id": item.priority_rule_id,
        "recommended_action": item.recommended_action,
        "field_confirmation": confirmation_view(item.scenario_id),
        "work_status": work_status_for(item.scenario_id),
        "rank": item.rank,
        "queue": item.queue,
        "queue_reason": item.queue_reason,
        "power_loss_ratio": item.verified_power_loss_ratio,
        "power_loss_reason": item.power_loss_reason,
        "virtual_bind": item.snapshot.binding_provenance == "virtual_bind",
        "binding_provenance": item.snapshot.binding_provenance,
        "thermal_image_url": THERMAL_IMAGE_URLS.get(item.scenario_id),
        "in_needs_review": item.assessment.safety_grade is None,
        "why": list(why_for(item)),
        "references": list(references_for(item)),
        "info_gap": list(item.assessment.info_gap),
        "rationale": list(item.assessment.rationale),
        "input": snapshot_payload(item.snapshot),
        "assessment": assessment_payload(item.assessment),
    }


def worklist_payload(
    worklist: InspectionWorklist,
    *,
    scenario_ids: Optional[list[str]] = None,
    sampled: bool = False,
    seed: Optional[int] = None,
) -> Dict[str, Any]:
    urgent = [work_item_payload(item) for item in worklist.urgent]
    inspection = [work_item_payload(item) for item in worklist.inspection]
    review = [work_item_payload(item) for item in worklist.review]
    excluded = [work_item_payload(item) for item in worklist.excluded]
    return {
        "summary": {
            "total": len(urgent) + len(inspection) + len(review) + len(excluded),
            "urgent": len(urgent),
            "inspection": len(inspection),
            "review": len(review),
            "excluded": len(excluded),
        },
        "urgent": urgent,
        "inspection": inspection,
        "review": review,
        "excluded": excluded,
        "policy": worklist.policy,
        "policy_version": worklist.policy_version,
        "scenario_ids": scenario_ids,
        "sampled": sampled,
        "seed": seed,
    }
