from __future__ import annotations

import unittest

from app.safety.scenarios import (
    compose_worklist,
    evaluate_scenario,
    get_scenario,
    list_scenario_ids,
    sample_scenario_ids,
    sample_worklist,
)


class ScenarioRuntimeTests(unittest.TestCase):
    def test_selecting_a_scenario_loads_inputs_then_evaluates(self) -> None:
        snapshot = get_scenario("S8")
        self.assertEqual(snapshot.asset_id, "panel:PV-639")
        self.assertEqual(snapshot.asset_type, "panel")
        self.assertEqual(snapshot.thermal.predicted_class, "No-Anomaly")
        self.assertEqual(snapshot.electrical.pattern, "open_circuit")
        result = evaluate_scenario("S8")
        self.assertEqual(result.safety_grade, "B")

    def test_random_sample_uses_catalog_only(self) -> None:
        ids = sample_scenario_ids(3, seed=7)
        self.assertEqual(len(ids), 3)
        self.assertEqual(len(set(ids)), 3)
        for sid in ids:
            self.assertIn(sid, list_scenario_ids())
        self.assertEqual(sample_scenario_ids(3, seed=7), ids)

    def test_random_sample_does_not_invent_beyond_catalog(self) -> None:
        with self.assertRaises(ValueError):
            sample_scenario_ids(9, seed=1)

    def test_worklist_from_random_sample_is_ranked(self) -> None:
        worklist = sample_worklist(5, seed=21)
        self.assertEqual(len(worklist.ranked) + len(worklist.needs_review), 5)
        grades = [item.assessment.safety_grade for item in worklist.ranked]
        self.assertEqual(grades, sorted(grades, key=lambda g: {"A": 0, "B": 1, "C": 2}[g]))
        self.assertEqual(sample_worklist(5, seed=21), worklist)

    def test_compose_unknown_id_fails(self) -> None:
        with self.assertRaises(KeyError):
            compose_worklist(("S1", "S99"))

    def test_empty_worklist(self) -> None:
        worklist = compose_worklist(())
        self.assertEqual(worklist.ranked, ())
        self.assertEqual(worklist.needs_review, ())


if __name__ == "__main__":
    unittest.main()
