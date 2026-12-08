from __future__ import annotations

import unittest

import json
from pathlib import Path

from app.safety.scenarios import (
    DEMO_SITE_SCENARIOS,
    THERMAL_IMAGE_URLS,
    catalog,
    compose_worklist,
    evaluate_scenario,
    get_scenario,
    list_scenario_ids,
    sample_scenario_ids,
    sample_worklist,
)


class ScenarioRuntimeTests(unittest.TestCase):
    def test_original_s1_snapshot_stays_a_circuit_without_thermal(self) -> None:
        snapshot = get_scenario("S1")
        self.assertEqual(snapshot.asset_id, "circuit:I1-600V-9A-10uF")
        self.assertIsNone(snapshot.thermal)
        self.assertEqual(snapshot.arc.window_id, "arc_41770_I1_600V_9A_10uF_target1")
        self.assertIsNone(snapshot.power_loss_ratio)

    def test_added_demo_inputs_use_stored_predictions_and_distinct_rows(self) -> None:
        cell = get_scenario("B-6225")
        self.assertEqual(cell.thermal.predicted_class, "Cell")
        self.assertEqual(cell.thermal.candidate_set, ("Cell",))
        self.assertEqual(cell.thermal.uncertainty_status, "single")
        soil = get_scenario("C-SOIL-OC")
        self.assertEqual(soil.electrical.source_row, 45212)
        self.assertEqual(soil.electrical.provenance, "virtual_bind")
        self.assertNotEqual(soil.electrical.source_row, 116643)
        normal = get_scenario("C-NA-OC")
        self.assertEqual(normal.thermal.predicted_class, "No-Anomaly")
        self.assertEqual(normal.electrical.source_row, 76949)
        arc = get_scenario("A-ARC-150N")
        self.assertEqual(arc.asset_type, "circuit")
        self.assertIsNone(arc.thermal)
        self.assertEqual(arc.arc.status, "positive")
        pairs = {
            "B-4662": ("Cell-Multi", "Cell"),
            "B-817": ("Offline-Module", "No-Anomaly"),
            "B-4886": ("Cell", "Vegetation"),
            "B-3757": ("Cracking", "Cell-Multi"),
            "B-3773": ("Vegetation", "Cell-Multi"),
        }
        for scenario_id, candidate_set in pairs.items():
            thermal = get_scenario(scenario_id).thermal
            self.assertEqual(thermal.candidate_set, candidate_set)
            self.assertEqual(thermal.uncertainty_status, "top2")
            self.assertIn(scenario_id, DEMO_SITE_SCENARIOS["daejeon-b"])
            self.assertIn(scenario_id, DEMO_SITE_SCENARIOS["priority-demo"])

    def test_every_thermal_panel_has_an_image_file(self) -> None:
        root = Path("backend")
        for scenario_id, snapshot in catalog().items():
            if snapshot.thermal is None:
                self.assertNotIn(scenario_id, THERMAL_IMAGE_URLS)
                continue
            url = THERMAL_IMAGE_URLS.get(scenario_id)
            self.assertTrue(url, scenario_id)
            name = url.rsplit("/", 1)[-1]
            folder = (
                "ml/solarops_model/demo_images"
                if url.startswith("/demo-gallery/")
                else "ml/demo_gallery"
            )
            self.assertTrue((root / folder / name).is_file(), url)

    def test_priority_demo_is_the_unique_union(self) -> None:
        thematic = []
        for site in ("daejeon-a", "daejeon-b", "daejeon-c"):
            thematic.extend(DEMO_SITE_SCENARIOS[site])
        self.assertEqual(len(thematic), len(set(thematic)))
        priority = DEMO_SITE_SCENARIOS["priority-demo"]
        self.assertEqual(list(priority), thematic)
        self.assertEqual(len(priority), len(set(priority)))
        frontend = json.loads(
            Path("frontend/lib/demo-sites.json").read_text(encoding="utf-8")
        )
        self.assertEqual(frontend["priority-demo"], list(priority))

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
            sample_scenario_ids(len(list_scenario_ids()) + 1, seed=1)

    def test_worklist_from_random_sample_covers_every_selected_id(self) -> None:
        worklist = sample_worklist(5, seed=21)
        placed = (
            worklist.urgent
            + worklist.inspection
            + worklist.review
            + worklist.excluded
        )
        self.assertEqual(len(placed), 5)
        self.assertEqual(sample_worklist(5, seed=21), worklist)

    def test_compose_unknown_id_fails(self) -> None:
        with self.assertRaises(KeyError):
            compose_worklist(("S1", "S99"))

    def test_empty_worklist(self) -> None:
        worklist = compose_worklist(())
        self.assertEqual(worklist.urgent, ())
        self.assertEqual(worklist.inspection, ())
        self.assertEqual(worklist.review, ())
        self.assertEqual(worklist.excluded, ())


if __name__ == "__main__":
    unittest.main()
