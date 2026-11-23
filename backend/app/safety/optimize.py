"""Safety-inspection 0-1 knapsack. Does not use report generation impact or true_label."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional, Sequence, Tuple

from app.safety.dto import AssetSnapshot, SafetyAssessment
from app.safety.evaluate import evaluate_safety
from app.safety.scenarios import get_scenario

# Same minutes as the demo SIM_BY_CLASS table. Not measured and not from a report.
ASSUMED_REPAIR_MINUTES: Dict[str, int] = {
    "Hot-Spot": 90,
    "Cracking": 120,
    "Shadowing": 15,
    "Soiling": 20,
    "Cell": 30,
    "Cell-Multi": 30,
    "Diode": 30,
    "Diode-Multi": 30,
    "Hot-Spot-Multi": 30,
    "Offline-Module": 30,
    "Vegetation": 30,
    "No-Anomaly": 30,
}
DEFAULT_ASSUMED_REPAIR_MINUTES = 30

ASSUMPTIONS = (
    "Objective maximizes lexicographic inspection counts (A, then B, then C).",
    "This is a time-constrained inspection plan, not a prediction of accident reduction or recovered kW.",
    "assumed_inspection_minutes are assumed (time_provenance=assumed); they are not field measurements.",
    "Only panel assets with CP single and safety grade A/B/C enter the module knapsack.",
    "Diagnostic review (CP top2/uncertain, needs_review) is not assigned a time and is not in the knapsack budget.",
    "Circuit/string assets are not module knapsack items.",
    "Every safety-grade A asset is listed in urgent_review even if also selected.",
)


@dataclass(frozen=True)
class PackedItem:
    scenario_id: str
    snapshot: AssetSnapshot
    assessment: SafetyAssessment
    assumed_repair_minutes: Optional[int]


@dataclass(frozen=True)
class _Score:
    count_a: int
    count_b: int
    count_c: int
    minutes: int
    asset_ids: Tuple[str, ...]
    scenario_ids: Tuple[str, ...]

    def beats(self, other: "_Score") -> bool:
        left = (self.count_a, self.count_b, self.count_c)
        right = (other.count_a, other.count_b, other.count_c)
        if left != right:
            return left > right
        if self.minutes != other.minutes:
            return self.minutes < other.minutes
        if self.asset_ids != other.asset_ids:
            return self.asset_ids < other.asset_ids
        return self.scenario_ids < other.scenario_ids

    def with_item(self, item: PackedItem) -> "_Score":
        grade = item.assessment.safety_grade
        return _Score(
            count_a=self.count_a + (1 if grade == "A" else 0),
            count_b=self.count_b + (1 if grade == "B" else 0),
            count_c=self.count_c + (1 if grade == "C" else 0),
            minutes=self.minutes + int(item.assumed_repair_minutes or 0),
            asset_ids=tuple(sorted(self.asset_ids + (item.snapshot.asset_id,))),
            scenario_ids=tuple(sorted(self.scenario_ids + (item.scenario_id,))),
        )


_EMPTY_SCORE = _Score(0, 0, 0, 0, (), ())


def assumed_repair_minutes(ism_class: Optional[str]) -> int:
    if ism_class is None:
        return DEFAULT_ASSUMED_REPAIR_MINUTES
    return ASSUMED_REPAIR_MINUTES.get(ism_class, DEFAULT_ASSUMED_REPAIR_MINUTES)


def _cp_status(snapshot: AssetSnapshot) -> Optional[str]:
    if snapshot.thermal is None:
        return None
    return snapshot.thermal.uncertainty_status


def _electrical_pattern(snapshot: AssetSnapshot) -> Optional[str]:
    if snapshot.electrical is None:
        return None
    return snapshot.electrical.pattern


def _needs_diagnostic(item: PackedItem) -> bool:
    cp_status = _cp_status(item.snapshot)
    if cp_status in ("top2", "uncertain"):
        return True
    if item.assessment.safety_grade is None:
        return True
    return False


def _task_type(item: PackedItem, *, diagnostic: bool) -> str:
    if diagnostic:
        return "diagnostic_review"
    if item.snapshot.asset_type != "panel":
        if item.assessment.safety_grade == "A":
            return "circuit_emergency"
        return "circuit_review"
    pattern = _electrical_pattern(item.snapshot)
    thermal = item.snapshot.thermal
    no_thermal_fault = thermal is None or thermal.predicted_class == "No-Anomaly"
    if pattern in ("open_circuit", "short_circuit") and no_thermal_fault:
        return "electrical_inspection"
    if thermal is not None and thermal.predicted_class != "No-Anomaly":
        return "thermal_inspection"
    if pattern in ("open_circuit", "short_circuit"):
        return "electrical_inspection"
    return "inspection"


def _inspection_reason(item: PackedItem, *, diagnostic: bool) -> str:
    pattern = _electrical_pattern(item.snapshot)
    thermal = item.snapshot.thermal
    cp_status = _cp_status(item.snapshot)
    if diagnostic:
        if cp_status == "top2":
            return (
                "CP top2: defect type is not confirmed. Additional diagnostic review is required. "
                "Safety grade is unchanged."
            )
        if cp_status == "uncertain":
            return (
                "CP uncertain: defect type is withheld. Additional diagnostic review is required. "
                "Not treated as safe."
            )
        return "Information gap: safety grade was not assigned. Additional diagnostic review is required."
    if item.snapshot.asset_type != "panel":
        if item.assessment.safety_grade == "A":
            return "Circuit/string emergency. Not a module inspection-plan item."
        return "Circuit/string asset. Not a module inspection-plan item."
    if pattern in ("open_circuit", "short_circuit") and (
        thermal is None or thermal.predicted_class == "No-Anomaly"
    ):
        label = "개방회로" if pattern == "open_circuit" else "단락"
        return (
            f"전기적 {label} 이상 확인. "
            "Assumed minutes are for electrical inspection, not thermal-fault repair. "
            "No-Anomaly thermal output does not lower the electrical safety grade."
        )
    if thermal is not None and thermal.predicted_class != "No-Anomaly":
        extra = ""
        if pattern in ("open_circuit", "short_circuit"):
            extra = " Electrical open/short is also present; safety grade follows the electrical rule."
        return f"CP single thermal class {thermal.predicted_class} inspection.{extra}"
    return "Assumed inspection under the time-constrained safety plan."


def _recommended_action(item: PackedItem, *, diagnostic: bool) -> str:
    if diagnostic:
        return "Confirm defect type in the field before treating this as a scheduled repair."
    inspections = item.assessment.recommended_inspections
    if inspections:
        return inspections[0].reason
    if item.assessment.safety_grade == "A":
        return "Urgent qualified response. Inclusion in the inspection plan does not close the emergency."
    return "Carry out the assumed inspection within the planned window."


def pack_snapshot(snapshot: AssetSnapshot, scenario_id: str) -> PackedItem:
    assessment = evaluate_safety(snapshot)
    minutes = None
    if snapshot.asset_type == "panel" and snapshot.thermal is not None:
        minutes = assumed_repair_minutes(snapshot.thermal.predicted_class)
    return PackedItem(
        scenario_id=scenario_id,
        snapshot=snapshot,
        assessment=assessment,
        assumed_repair_minutes=minutes,
    )


def pack_scenario(scenario_id: str) -> PackedItem:
    return pack_snapshot(get_scenario(scenario_id), scenario_id)


def _is_knapsack_candidate(item: PackedItem) -> bool:
    if item.snapshot.asset_type != "panel":
        return False
    if item.assessment.safety_grade not in ("A", "B", "C"):
        return False
    if _cp_status(item.snapshot) != "single":
        return False
    if item.assumed_repair_minutes is None or item.assumed_repair_minutes <= 0:
        return False
    return True


def _lex_knapsack(items: Sequence[PackedItem], capacity: int) -> Tuple[Tuple[PackedItem, ...], int]:
    """0-1 knapsack over all candidates. Maximize (A, B, C), then min minutes, then asset_id."""

    eligible = sorted(
        [item for item in items if _is_knapsack_candidate(item)],
        key=lambda item: (item.snapshot.asset_id, item.scenario_id),
    )
    cap = max(int(capacity), 0)
    n = len(eligible)
    best: List[List[_Score]] = [[_EMPTY_SCORE for _ in range(cap + 1)] for _ in range(n + 1)]

    for i, item in enumerate(eligible, start=1):
        minutes = int(item.assumed_repair_minutes or 0)
        for weight in range(cap + 1):
            skip = best[i - 1][weight]
            best[i][weight] = skip
            if minutes <= weight:
                candidate = best[i - 1][weight - minutes].with_item(item)
                if candidate.beats(best[i][weight]):
                    best[i][weight] = candidate

    winner = best[n][cap]
    chosen_ids = set(winner.scenario_ids)
    chosen = tuple(item for item in eligible if item.scenario_id in chosen_ids)
    return chosen, winner.minutes


def _asset(
    item: PackedItem,
    reason: str,
    *,
    in_inspection_plan: bool,
    in_urgent_review: bool,
    in_diagnostic_review: bool,
    in_needs_review: bool,
) -> dict:
    thermal = item.snapshot.thermal
    diagnostic = in_diagnostic_review and not in_inspection_plan
    minutes = None if diagnostic else item.assumed_repair_minutes
    time_provenance = None if minutes is None else "assumed"
    return {
        "scenario_id": item.scenario_id,
        "asset_id": item.snapshot.asset_id,
        "asset_type": item.snapshot.asset_type,
        "safety_grade": item.assessment.safety_grade,
        "asset_scope": item.assessment.asset_scope,
        "cp_status": _cp_status(item.snapshot),
        "predicted_class": None if thermal is None else thermal.predicted_class,
        "candidate_set": [] if thermal is None else list(thermal.candidate_set),
        "task_type": _task_type(item, diagnostic=_needs_diagnostic(item)),
        "inspection_reason": _inspection_reason(item, diagnostic=_needs_diagnostic(item)),
        "recommended_action": _recommended_action(item, diagnostic=_needs_diagnostic(item)),
        "assumed_inspection_minutes": minutes,
        "time_provenance": time_provenance,
        "assumed_repair_minutes": item.assumed_repair_minutes,
        "repair_minutes_provenance": None if item.assumed_repair_minutes is None else "assumed",
        "in_inspection_plan": in_inspection_plan,
        "in_urgent_review": in_urgent_review,
        "in_diagnostic_review": in_diagnostic_review,
        "in_needs_review": in_needs_review,
        "counts_toward_plan_minutes": in_inspection_plan,
        "performance": {"power_loss_ratio": item.assessment.power_loss_ratio},
        "reason": reason,
        "selection_reason": reason if in_inspection_plan else None,
        "exclusion_reason": None if in_inspection_plan else reason,
    }


def optimize_packed(
    packed: Sequence[PackedItem],
    available_minutes: int,
) -> dict:
    capacity = max(int(available_minutes), 0)
    selected, used = _lex_knapsack(packed, capacity)
    selected_ids = {item.scenario_id for item in selected}

    by_grade: Dict[str, dict] = {
        "A": {"selected": [], "unscheduled": []},
        "B": {"selected": [], "unscheduled": []},
        "C": {"selected": [], "unscheduled": []},
    }
    for item in packed:
        grade = item.assessment.safety_grade
        if grade not in by_grade or not _is_knapsack_candidate(item):
            continue
        bucket = "selected" if item.scenario_id in selected_ids else "unscheduled"
        by_grade[grade][bucket].append(item.scenario_id)

    selection_reason: Dict[str, str] = {}
    exclusion_reason: Dict[str, str] = {}
    urgent_reason: Dict[str, str] = {}
    diagnostic_reason: Dict[str, str] = {}
    excluded: List[PackedItem] = []
    needs: List[PackedItem] = []
    urgent: List[PackedItem] = []
    diagnostic: List[PackedItem] = []

    for item in selected:
        selection_reason[item.scenario_id] = (
            "Selected by joint lexicographic knapsack: maximize inspection counts "
            "(A, then B, then C), then minimize assumed minutes. "
            "This is an inspection plan, not recovered kW or accident reduction."
        )

    for item in packed:
        sid = item.scenario_id
        grade = item.assessment.safety_grade
        cp_status = _cp_status(item.snapshot)
        diagnostic_hit = _needs_diagnostic(item)

        if grade == "A":
            urgent.append(item)
            if sid in selected_ids:
                urgent_reason[sid] = (
                    "Safety grade A requires urgent response even if included in the "
                    "time-constrained inspection plan. General maintenance minutes do not "
                    "close an emergency."
                )
            elif item.snapshot.asset_type != "panel":
                urgent_reason[sid] = (
                    "Safety grade A on a circuit/string asset. Not a module knapsack item."
                )
            elif cp_status != "single":
                urgent_reason[sid] = (
                    "Safety grade A takes priority, but CP is not single so the asset is "
                    "not a confirmed knapsack candidate. Additional diagnostic review is required."
                )
            elif item.assumed_repair_minutes is None or item.assumed_repair_minutes <= 0:
                urgent_reason[sid] = (
                    "Safety grade A with no assumed inspection minutes. Routed to urgent_review."
                )
            else:
                urgent_reason[sid] = (
                    "Safety grade A candidate was not selected under the assumed time budget. "
                    "Not treated as safe."
                )

        if diagnostic_hit:
            diagnostic.append(item)
            diagnostic_reason[sid] = _inspection_reason(item, diagnostic=True)

        if sid in selected_ids:
            continue
        if grade is None:
            needs.append(item)
            exclusion_reason[sid] = (
                "safety_grade is null; information gap, not treated as safe. "
                "Listed under needs_review and diagnostic_review. Not in the inspection-plan budget."
            )
            continue

        if item.snapshot.asset_type != "panel":
            exclusion_reason[sid] = "Circuit/string assets are not module knapsack items."
        elif cp_status == "top2":
            exclusion_reason[sid] = (
                "CP top2: defect type is uncertain, so this is diagnostic review, "
                f"not a scheduled repair. Safety grade {grade} is unchanged. "
                "Diagnostic time is not included in the inspection-plan budget."
            )
        elif cp_status == "uncertain":
            exclusion_reason[sid] = (
                "CP uncertain: additional confirmation required. "
                f"Safety grade {grade} is unchanged. "
                "Diagnostic time is not included in the inspection-plan budget."
            )
        elif cp_status != "single":
            exclusion_reason[sid] = "No CP single prediction; not a module knapsack candidate."
        elif not _is_knapsack_candidate(item):
            exclusion_reason[sid] = "Not a knapsack candidate (missing assumed minutes or grade)."
        else:
            exclusion_reason[sid] = (
                "Not selected: another combination has a better lexicographic inspection-count "
                "vector or equal counts with lower assumed minutes."
            )
        excluded.append(item)

    counts = {"A": 0, "B": 0, "C": 0}
    for item in selected:
        grade = item.assessment.safety_grade
        if grade in counts:
            counts[grade] += 1

    selected_ids_set = selected_ids
    urgent_ids = {item.scenario_id for item in urgent}
    diagnostic_ids = {item.scenario_id for item in diagnostic}
    needs_ids = {item.scenario_id for item in needs}

    def payload(item: PackedItem, reason: str) -> dict:
        sid = item.scenario_id
        return _asset(
            item,
            reason,
            in_inspection_plan=sid in selected_ids_set,
            in_urgent_review=sid in urgent_ids,
            in_diagnostic_review=sid in diagnostic_ids,
            in_needs_review=sid in needs_ids,
        )

    return {
        "optimization_mode": "safety_inspection",
        "available_minutes": capacity,
        "remaining_minutes": capacity - used,
        "total_assumed_inspection_minutes": used,
        "total_assumed_repair_minutes": used,
        "selected_count_by_safety_grade": counts,
        "selected_assets": [
            payload(item, selection_reason[item.scenario_id]) for item in selected
        ],
        "excluded_assets": [
            payload(item, exclusion_reason.get(item.scenario_id, "excluded"))
            for item in excluded
        ],
        "urgent_review": [
            payload(item, urgent_reason.get(item.scenario_id, "urgent_review"))
            for item in urgent
        ],
        "diagnostic_review": [
            payload(item, diagnostic_reason.get(item.scenario_id, "diagnostic_review"))
            for item in diagnostic
        ],
        "needs_review": [
            payload(
                item,
                "safety_grade is null; information gap, not treated as safe.",
            )
            for item in needs
        ],
        "by_grade": by_grade,
        "selection_reason": selection_reason,
        "exclusion_reason": exclusion_reason,
        "urgent_reason": urgent_reason,
        "diagnostic_reason": diagnostic_reason,
        "assumptions": list(ASSUMPTIONS),
        "provenance": {
            "repair_minutes": "assumed",
            "inspection_minutes": "assumed",
            "safety_grade": "evaluated",
            "thermal": "ThermalPrediction (no true_label)",
            "objective": "lexicographic_inspection_counts",
            "diagnostic_review": "not_in_knapsack_budget",
        },
    }


def optimize_safety_inspection(
    scenario_ids: Sequence[str],
    available_minutes: int,
) -> dict:
    packed = [pack_scenario(sid) for sid in scenario_ids]
    return optimize_packed(packed, available_minutes)
