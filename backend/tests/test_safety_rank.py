from __future__ import annotations

import unittest
from dataclasses import replace

from app.safety.dto import SafetyAssessment
from app.safety.evaluate import evaluate_safety
from app.safety.rank import RANK_POLICY, rank_inspections
from app.safety.scenarios import compose_worklist, get_scenario, list_scenario_ids


def _with_loss(scenario_id: str, loss: float | None) -> SafetyAssessment:
    snapshot = replace(get_scenario(scenario_id), power_loss_ratio=loss)
    return evaluate_safety(snapshot)


class RankTests(unittest.TestCase):
    def test_grade_order_a_b_c_then_null_queue(self) -> None:
        worklist = compose_worklist(list_scenario_ids())
        grades = [item.assessment.safety_grade for item in worklist.ranked]
        self.assertEqual(grades, ["A", "A", "B", "B", "B", "C", "C"])
        self.assertEqual(
            [item.scenario_id for item in worklist.ranked],
            ["S1", "S7", "S4", "S3", "S8", "S2", "S5"],
        )
        self.assertEqual(len(worklist.needs_review), 1)
        self.assertEqual(worklist.needs_review[0].scenario_id, "S6")
        self.assertIsNone(worklist.needs_review[0].assessment.safety_grade)
        self.assertEqual(worklist.needs_review[0].queue, "needs_review")

    def test_null_grade_not_in_ranked_inspection_queue(self) -> None:
        worklist = compose_worklist(("S6", "S2", "S1"))
        ranked_ids = [item.scenario_id for item in worklist.ranked]
        self.assertEqual(ranked_ids, ["S1", "S2"])
        self.assertEqual([item.scenario_id for item in worklist.needs_review], ["S6"])

    def test_known_loss_sorts_before_null_within_grade(self) -> None:
        high = _with_loss("S3", 0.40)
        low = _with_loss("S8", 0.10)
        missing = evaluate_safety(get_scenario("S5"))
        self.assertIsNone(missing.power_loss_ratio)
        worklist = rank_inspections(
            [missing, low, high],
            scenario_ids=["S5", "S8", "S3"],
        )
        order = [item.scenario_id for item in worklist.ranked]
        self.assertEqual(order, ["S3", "S8", "S5"])
        self.assertEqual(worklist.ranked[0].assessment.power_loss_ratio, 0.40)
        self.assertEqual(worklist.ranked[1].assessment.power_loss_ratio, 0.10)
        self.assertIsNone(worklist.ranked[2].assessment.power_loss_ratio)

    def test_does_not_invent_loss_to_break_ties(self) -> None:
        worklist = compose_worklist(("S3", "S4", "S5", "S8"))
        for item in worklist.ranked:
            self.assertIsNone(item.assessment.power_loss_ratio)
        ids = [item.scenario_id for item in worklist.ranked]
        asset_ids = [item.assessment.asset_id for item in worklist.ranked]
        self.assertEqual(asset_ids, sorted(asset_ids))
        self.assertEqual(ids, ["S4", "S3", "S8", "S5"])

    def test_a_without_loss_still_outranks_b_with_loss(self) -> None:
        a = evaluate_safety(get_scenario("S1"))
        b = _with_loss("S8", 0.99)
        worklist = rank_inspections([b, a], scenario_ids=["S8", "S1"])
        self.assertEqual([item.scenario_id for item in worklist.ranked], ["S1", "S8"])

    def test_rank_is_deterministic(self) -> None:
        ids = ("S7", "S1", "S6", "S5", "S2")
        first = compose_worklist(ids)
        second = compose_worklist(ids)
        self.assertEqual(first, second)

    def test_policy_is_explicit(self) -> None:
        self.assertIn("null is never treated as safe", RANK_POLICY)
        self.assertIn("not replaced with 0", RANK_POLICY)


if __name__ == "__main__":
    unittest.main()
