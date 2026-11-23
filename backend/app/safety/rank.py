"""Deterministic inspection ranking. Does not invent loss rates."""

from __future__ import annotations

from typing import Iterable, Optional, Sequence, Tuple

from app.safety.dto import RankedItem, RankedWorklist, SafetyAssessment

RANK_POLICY = (
    "1) safety_grade A, then B, then C. "
    "2) safety_grade=null is never treated as safe; it goes to needs_review. "
    "3) Within a grade, items with a numeric power_loss_ratio sort before items with null, "
    "highest verified loss first. "
    "4) null loss is not replaced with 0 or any synthetic value. "
    "5) Remaining ties break on asset_id, then scenario_id, for a stable order."
)

_GRADE_ORDER = {"A": 0, "B": 1, "C": 2}


def _sort_key(item: RankedItem) -> Tuple[int, int, float, str, str]:
    grade = item.assessment.safety_grade
    grade_rank = _GRADE_ORDER.get(grade or "", 99)
    loss = item.assessment.power_loss_ratio
    has_loss = 0 if loss is not None else 1
    # Descending loss for known values; ignored when has_loss == 1.
    loss_sort = 0.0 if loss is None else -float(loss)
    return (
        grade_rank,
        has_loss,
        loss_sort,
        item.assessment.asset_id,
        item.scenario_id or "",
    )


def rank_inspections(
    assessments: Sequence[SafetyAssessment],
    scenario_ids: Optional[Sequence[Optional[str]]] = None,
) -> RankedWorklist:
    """Split A/B/C from null and sort. Same inputs always yield the same order."""

    if scenario_ids is not None and len(scenario_ids) != len(assessments):
        raise ValueError("scenario_ids length must match assessments")

    ranked: list[RankedItem] = []
    needs_review: list[RankedItem] = []
    for index, assessment in enumerate(assessments):
        scenario_id = None if scenario_ids is None else scenario_ids[index]
        if assessment.safety_grade is None:
            needs_review.append(
                RankedItem(
                    assessment=assessment,
                    scenario_id=scenario_id,
                    queue="needs_review",
                )
            )
        else:
            ranked.append(
                RankedItem(
                    assessment=assessment,
                    scenario_id=scenario_id,
                    queue="inspection",
                )
            )

    ranked_sorted = tuple(sorted(ranked, key=_sort_key))
    review_sorted = tuple(
        sorted(
            needs_review,
            key=lambda item: (item.assessment.asset_id, item.scenario_id or ""),
        )
    )
    return RankedWorklist(
        ranked=ranked_sorted,
        needs_review=review_sorted,
        policy=RANK_POLICY,
    )


def assessments_from_items(items: Iterable[RankedItem]) -> Tuple[SafetyAssessment, ...]:
    return tuple(item.assessment for item in items)
