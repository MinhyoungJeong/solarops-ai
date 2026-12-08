"""Exclusive inspection queues and lexicographic order. No time budget."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional, Sequence, Tuple

from app.safety.dto import AssetSnapshot, SafetyAssessment
from app.safety.evaluate import evaluate_safety
from app.safety.priority import (
    POLICY_VERSION,
    PRIORITY_RANK,
    priority_confirmed,
    priority_fields,
    recommended_action,
    source_refs,
    why_priority,
)

VERIFIED_LOSS_METHOD = "same_asset_similar_irradiance_baseline"

QUEUE_POLICY = (
    "1) safety grade A is Urgent only, panel or circuit, and has no inspection rank. "
    "2) Otherwise CP top2, CP uncertain, or safety_grade null is Review. "
    "3) A panel with grade B or C, CP single, and a confirmed priority policy is Inspection. "
    "4) Everything else is Excluded. "
    "Inspection order is B then C, then High, Medium, Low, N/A, then a verified "
    "power_loss_ratio descending, then asset_id, then scenario_id. "
    "A missing loss stays null and is not treated as zero. "
    "Cracking is High when the policy is confirmed; CP uncertainty is a separate review reason."
)


@dataclass(frozen=True)
class WorkItem:
    scenario_id: str
    snapshot: AssetSnapshot
    assessment: SafetyAssessment
    queue: str
    queue_reason: str
    inspection_priority: Optional[str]
    priority_status: str
    priority_rule_id: Optional[str]
    recommended_action: str
    verified_power_loss_ratio: Optional[float]
    power_loss_reason: str
    rank: Optional[int]


@dataclass(frozen=True)
class InspectionWorklist:
    urgent: Tuple[WorkItem, ...]
    inspection: Tuple[WorkItem, ...]
    review: Tuple[WorkItem, ...]
    excluded: Tuple[WorkItem, ...]
    policy: str
    policy_version: str


def verified_power_loss(
    snapshot: AssetSnapshot,
    assessment: SafetyAssessment,
) -> Tuple[Optional[float], str]:
    """Use a ratio only when the snapshot records a verified baseline comparison.

    Passing the clipped-current quality gate inside evaluate_safety is not enough.
    """

    ratio = assessment.power_loss_ratio
    if ratio is None:
        return None, "power_loss_unavailable"
    if snapshot.power_loss_method != VERIFIED_LOSS_METHOD:
        return None, "baseline_comparison_not_verified"
    if snapshot.power_loss_provenance != "measured":
        return None, "baseline_comparison_not_verified"
    return ratio, "verified_same_asset_similar_irradiance"


def _cp_status(snapshot: AssetSnapshot) -> Optional[str]:
    if snapshot.thermal is None:
        return None
    return snapshot.thermal.uncertainty_status


def _assign_queue(
    snapshot: AssetSnapshot,
    assessment: SafetyAssessment,
) -> Tuple[str, str]:
    grade = assessment.safety_grade
    cp_status = _cp_status(snapshot)
    predicted = None if snapshot.thermal is None else snapshot.thermal.predicted_class
    if grade == "A":
        return (
            "urgent",
            "Safety grade A. Urgent response is separate from the inspection rank. "
            "CP status does not downgrade this alarm.",
        )
    if cp_status in ("top2", "uncertain") or grade is None:
        if cp_status == "top2":
            reason = "CP top2. Diagnostic review. Safety grade is unchanged."
        elif cp_status == "uncertain":
            reason = "CP uncertain. Additional confirmation. Not treated as safe."
        else:
            reason = "safety_grade is null. Information gap, not treated as safe."
        return "review", reason
    if (
        snapshot.asset_type == "panel"
        and grade in ("B", "C")
        and cp_status == "single"
        and priority_confirmed(predicted)
    ):
        return "inspection", "Eligible panel inspection. No time budget is applied."
    if snapshot.asset_type != "panel":
        return "excluded", "Not a panel inspection candidate."
    if not priority_confirmed(predicted):
        return "review", "Inspection priority policy is not confirmed for this class."
    return "excluded", "Not an eligible inspection candidate."


def _inspection_sort_key(item: WorkItem) -> Tuple:
    grade_rank = {"B": 0, "C": 1}.get(item.assessment.safety_grade or "", 9)
    priority_rank = PRIORITY_RANK.get(item.inspection_priority or "", 9)
    loss = item.verified_power_loss_ratio
    has_loss = 0 if loss is not None else 1
    loss_sort = 0.0 if loss is None else -float(loss)
    return (
        grade_rank,
        priority_rank,
        has_loss,
        loss_sort,
        item.assessment.asset_id,
        item.scenario_id,
    )


def _review_sort_key(item: WorkItem) -> Tuple[str, str]:
    return (item.assessment.asset_id, item.scenario_id)


def ordered_for_execution(items: Sequence[WorkItem]) -> Tuple[WorkItem, ...]:
    """Plan work sequence. Urgent assets use the existing review key; the rest use the inspection key."""

    urgent = [item for item in items if item.queue == "urgent" or item.assessment.safety_grade == "A"]
    urgent_ids = {id(item) for item in urgent}
    rest = [item for item in items if id(item) not in urgent_ids]
    return tuple(sorted(urgent, key=_review_sort_key) + sorted(rest, key=_inspection_sort_key))


def build_worklist_from_snapshots(
    pairs: Sequence[Tuple[str, AssetSnapshot]],
) -> InspectionWorklist:
    grouped: Dict[str, List[WorkItem]] = {
        "urgent": [],
        "inspection": [],
        "review": [],
        "excluded": [],
    }
    for scenario_id, snapshot in pairs:
        assessment = evaluate_safety(snapshot)
        queue, reason = _assign_queue(snapshot, assessment)
        level, status, rule_id = priority_fields(snapshot.thermal)
        loss, loss_reason = verified_power_loss(snapshot, assessment)
        grouped[queue].append(
            WorkItem(
                scenario_id=scenario_id,
                snapshot=snapshot,
                assessment=assessment,
                queue=queue,
                queue_reason=reason,
                inspection_priority=level,
                priority_status=status,
                priority_rule_id=rule_id,
                recommended_action=recommended_action(snapshot.thermal, assessment),
                verified_power_loss_ratio=loss,
                power_loss_reason=loss_reason,
                rank=None,
            )
        )

    inspection_sorted = tuple(sorted(grouped["inspection"], key=_inspection_sort_key))
    inspection = tuple(
        WorkItem(
            scenario_id=item.scenario_id,
            snapshot=item.snapshot,
            assessment=item.assessment,
            queue=item.queue,
            queue_reason=item.queue_reason,
            inspection_priority=item.inspection_priority,
            priority_status=item.priority_status,
            priority_rule_id=item.priority_rule_id,
            recommended_action=item.recommended_action,
            verified_power_loss_ratio=item.verified_power_loss_ratio,
            power_loss_reason=item.power_loss_reason,
            rank=index,
        )
        for index, item in enumerate(inspection_sorted, start=1)
    )
    return InspectionWorklist(
        urgent=tuple(sorted(grouped["urgent"], key=_review_sort_key)),
        inspection=inspection,
        review=tuple(sorted(grouped["review"], key=_review_sort_key)),
        excluded=tuple(sorted(grouped["excluded"], key=_review_sort_key)),
        policy=QUEUE_POLICY,
        policy_version=POLICY_VERSION,
    )


def why_for(item: WorkItem) -> Tuple[str, ...]:
    return why_priority(
        assessment=item.assessment,
        predicted_class=None if item.snapshot.thermal is None else item.snapshot.thermal.predicted_class,
        inspection_priority=item.inspection_priority,
        priority_status=item.priority_status,
        verified_loss=item.verified_power_loss_ratio,
        loss_reason=item.power_loss_reason,
        cp_status=None if item.snapshot.thermal is None else item.snapshot.thermal.uncertainty_status,
    )


def references_for(item: WorkItem) -> Tuple[dict, ...]:
    predicted = None if item.snapshot.thermal is None else item.snapshot.thermal.predicted_class
    return source_refs(predicted)
