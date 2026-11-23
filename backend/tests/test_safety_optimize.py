"""Safety-inspection knapsack. Operating path must not read true_label or report kWDC."""

from __future__ import annotations

import ast
import json
import unittest
from dataclasses import replace
from pathlib import Path

from app.safety.dto import (
    AssetSnapshot,
    ChannelObservation,
    ElectricalObservation,
    ThermalPrediction,
)
from app.safety.optimize import optimize_packed, optimize_safety_inspection, pack_snapshot
from app.safety.scenarios import list_scenario_ids

BACKEND = Path(__file__).resolve().parents[1]


def _thermal(predicted: str, status: str = "single", candidates: tuple[str, ...] | None = None) -> ThermalPrediction:
    names = candidates if candidates is not None else (predicted,)
    return ThermalPrediction(
        predicted_class=predicted,
        candidate_set=names,
        uncertainty_status=status,  # type: ignore[arg-type]
        model_name="swin_tiny_e0",
        model_version="test",
        top1_prob=0.9,
        message=predicted,
        provenance="measured",
    )


def _panel(
    asset_id: str,
    predicted: str,
    *,
    status: str = "single",
    candidates: tuple[str, ...] | None = None,
    electrical: str = "not_measured",
    insulation: str = "not_measured",
) -> AssetSnapshot:
    return AssetSnapshot(
        asset_id=asset_id,
        asset_type="panel",
        thermal=_thermal(predicted, status, candidates),
        electrical=ElectricalObservation(pattern=electrical, provenance="measured"),  # type: ignore[arg-type]
        arc=None,
        insulation=ChannelObservation(status=insulation, provenance="simulated"),  # type: ignore[arg-type]
        ground=ChannelObservation(status="not_measured", provenance="simulated"),
        power_loss_ratio=None,
        binding_provenance="measured",
    )


def _ids(rows: list[dict]) -> list[str]:
    return [row["scenario_id"] for row in rows]


def _dump(result: dict) -> str:
    return json.dumps(result)


class CatalogOptimizeTests(unittest.TestCase):
    def test_s1_to_s8_selects_cp_single_panels(self) -> None:
        result = optimize_safety_inspection(list_scenario_ids(), available_minutes=180)
        self.assertEqual(result["optimization_mode"], "safety_inspection")
        self.assertEqual(set(_ids(result["selected_assets"])), {"S3", "S8"})
        self.assertEqual(result["selected_count_by_safety_grade"], {"A": 0, "B": 2, "C": 0})
        self.assertEqual(result["total_assumed_repair_minutes"], 60)
        self.assertEqual(result["total_assumed_inspection_minutes"], 60)
        self.assertLessEqual(result["total_assumed_inspection_minutes"], 180)
        self.assertNotIn("total_simulated_impact_kwdc", result)
        self.assertNotIn("simulated_impact", _dump(result))
        self.assertNotIn("raptor", _dump(result).lower())
        self.assertNotIn("kwdc", _dump(result).lower())
        self.assertEqual({row["scenario_id"] for row in result["urgent_review"]}, {"S1", "S7"})
        self.assertEqual(_ids(result["needs_review"]), ["S6"])
        diagnostic = {row["scenario_id"]: row for row in result["diagnostic_review"]}
        self.assertEqual(set(diagnostic), {"S4", "S5", "S6"})
        self.assertEqual(diagnostic["S4"]["safety_grade"], "B")
        self.assertEqual(diagnostic["S4"]["cp_status"], "top2")
        self.assertEqual(diagnostic["S4"]["task_type"], "diagnostic_review")
        self.assertIsNone(diagnostic["S4"]["assumed_inspection_minutes"])
        self.assertFalse(diagnostic["S4"]["counts_toward_plan_minutes"])
        self.assertEqual(diagnostic["S5"]["safety_grade"], "C")
        self.assertTrue(diagnostic["S6"]["in_needs_review"])
        excluded = {row["scenario_id"]: row["reason"] for row in result["excluded_assets"]}
        self.assertIn("S2", excluded)
        self.assertIn("S4", excluded)
        self.assertIn("S5", excluded)
        self.assertNotIn("S8", excluded)
        self.assertIn("top2", excluded["S4"].lower())
        grades = {row["scenario_id"]: row["safety_grade"] for row in result["selected_assets"]}
        self.assertEqual(grades["S3"], "B")
        self.assertEqual(grades["S8"], "B")
        by_id = {row["scenario_id"]: row for row in result["selected_assets"]}
        self.assertEqual(by_id["S8"]["task_type"], "electrical_inspection")
        self.assertEqual(by_id["S8"]["assumed_inspection_minutes"], 30)
        self.assertEqual(by_id["S8"]["time_provenance"], "assumed")
        self.assertIn("전기", by_id["S8"]["inspection_reason"])
        self.assertIn("electrical inspection", by_id["S8"]["inspection_reason"].lower())
        self.assertIn("not thermal-fault repair", by_id["S8"]["inspection_reason"].lower())
        self.assertEqual(result["provenance"]["repair_minutes"], "assumed")
        self.assertEqual(result["provenance"]["diagnostic_review"], "not_in_knapsack_budget")
        self.assertIsNone(result["selected_assets"][0]["performance"]["power_loss_ratio"])

    def test_s8_keeps_grade_b_and_is_a_candidate(self) -> None:
        result = optimize_safety_inspection(["S8"], available_minutes=180)
        self.assertEqual(_ids(result["selected_assets"]), ["S8"])
        self.assertEqual(result["selected_assets"][0]["safety_grade"], "B")
        self.assertEqual(result["selected_assets"][0]["cp_status"], "single")
        self.assertEqual(result["selected_assets"][0]["predicted_class"], "No-Anomaly")
        self.assertEqual(result["selected_assets"][0]["repair_minutes_provenance"], "assumed")
        self.assertEqual(result["selected_assets"][0]["task_type"], "electrical_inspection")
        self.assertEqual(result["selected_assets"][0]["assumed_inspection_minutes"], 30)
        self.assertEqual(result["selected_assets"][0]["time_provenance"], "assumed")
        self.assertEqual(result["excluded_assets"], [])
        self.assertEqual(result["diagnostic_review"], [])


class LexicographicKnapsackTests(unittest.TestCase):
    def test_grade_a_count_outranks_more_b_and_c(self) -> None:
        items = [
            replace(
                pack_snapshot(_panel("panel:A", "Diode", insulation="positive"), "A-one"),
                assumed_repair_minutes=40,
            ),
            replace(
                pack_snapshot(_panel("panel:B1", "Cell", electrical="open_circuit"), "B-one"),
                assumed_repair_minutes=20,
            ),
            replace(
                pack_snapshot(_panel("panel:B2", "Cell", electrical="open_circuit"), "B-two"),
                assumed_repair_minutes=20,
            ),
            replace(
                pack_snapshot(_panel("panel:C", "Soiling"), "C-one"),
                assumed_repair_minutes=20,
            ),
        ]
        result = optimize_packed(items, available_minutes=40)
        self.assertEqual(_ids(result["selected_assets"]), ["A-one"])
        self.assertEqual(result["selected_count_by_safety_grade"]["A"], 1)
        self.assertEqual(result["selected_count_by_safety_grade"]["B"], 0)
        self.assertIn("A-one", _ids(result["urgent_review"]))

    def test_does_not_exceed_available_minutes(self) -> None:
        items = [
            pack_snapshot(_panel("panel:1", "Diode", electrical="open_circuit"), "B1"),
            pack_snapshot(_panel("panel:2", "Cell", electrical="open_circuit"), "B2"),
        ]
        result = optimize_packed(items, available_minutes=30)
        self.assertEqual(len(result["selected_assets"]), 1)
        self.assertLessEqual(result["total_assumed_repair_minutes"], 30)
        self.assertEqual(result["remaining_minutes"], 0)

    def test_joint_vector_beats_naive_sequential_a_then_b(self) -> None:
        """A fat 40-min item plus leftover 0 loses to a slimmer A plus a B."""

        a_fat = replace(
            pack_snapshot(_panel("panel:a-fat", "Diode", insulation="positive"), "A-fat"),
            assumed_repair_minutes=40,
        )
        a_slim = replace(
            pack_snapshot(_panel("panel:a-slim", "Diode", insulation="positive"), "A-slim"),
            assumed_repair_minutes=30,
        )
        b_fit = replace(
            pack_snapshot(_panel("panel:b-fit", "Cell", electrical="open_circuit"), "B-fit"),
            assumed_repair_minutes=10,
        )
        result = optimize_packed([a_fat, a_slim, b_fit], available_minutes=40)
        self.assertEqual(set(_ids(result["selected_assets"])), {"A-slim", "B-fit"})
        self.assertEqual(result["selected_count_by_safety_grade"], {"A": 1, "B": 1, "C": 0})
        self.assertEqual(result["total_assumed_repair_minutes"], 40)

    def test_same_counts_minimize_assumed_minutes(self) -> None:
        long_c = replace(
            pack_snapshot(_panel("panel:long", "Soiling"), "C-long"),
            assumed_repair_minutes=40,
        )
        short_c = replace(
            pack_snapshot(_panel("panel:short", "Soiling"), "C-short"),
            assumed_repair_minutes=25,
        )
        result = optimize_packed([long_c, short_c], available_minutes=40)
        self.assertEqual(_ids(result["selected_assets"]), ["C-short"])
        self.assertEqual(result["total_assumed_repair_minutes"], 25)

    def test_asset_id_tie_break_is_deterministic(self) -> None:
        left = replace(
            pack_snapshot(_panel("panel:aaa", "Soiling"), "C-aaa"),
            assumed_repair_minutes=30,
        )
        right = replace(
            pack_snapshot(_panel("panel:zzz", "Soiling"), "C-zzz"),
            assumed_repair_minutes=30,
        )
        first = optimize_packed([right, left], available_minutes=30)
        second = optimize_packed([left, right], available_minutes=30)
        self.assertEqual(_ids(first["selected_assets"]), ["C-aaa"])
        self.assertEqual(_ids(first["selected_assets"]), _ids(second["selected_assets"]))

    def test_unscheduled_and_selected_grade_a_are_both_in_urgent_review(self) -> None:
        a_item = pack_snapshot(_panel("panel:A", "Cracking", insulation="positive"), "A-long")
        a_fit = replace(
            pack_snapshot(_panel("panel:A2", "Diode", insulation="positive"), "A-fit"),
            assumed_repair_minutes=30,
        )
        b_item = pack_snapshot(_panel("panel:B", "Diode", electrical="open_circuit"), "B-fit")
        self.assertEqual(a_item.assumed_repair_minutes, 120)
        result = optimize_packed([a_item, a_fit, b_item], available_minutes=30)
        self.assertEqual(_ids(result["selected_assets"]), ["A-fit"])
        self.assertEqual(set(_ids(result["urgent_review"])), {"A-long", "A-fit"})
        self.assertIn("A-fit", result["urgent_reason"])
        self.assertIn("A-long", result["urgent_reason"])

    def test_top2_and_uncertain_need_confirmation_and_are_not_valued(self) -> None:
        top2 = pack_snapshot(
            _panel(
                "panel:top2",
                "Offline-Module",
                status="top2",
                candidates=("Offline-Module", "Cracking"),
            ),
            "C-top2",
        )
        uncertain_c = pack_snapshot(
            _panel(
                "panel:unc-c",
                "Cracking",
                status="uncertain",
                candidates=("Cracking", "Cell", "No-Anomaly"),
                electrical="shading",
            ),
            "C-unc",
        )
        uncertain_gap = pack_snapshot(
            _panel(
                "panel:unc-gap",
                "Cracking",
                status="uncertain",
                candidates=("Cracking", "Cell", "No-Anomaly"),
            ),
            "NULL-unc",
        )
        mapped = pack_snapshot(_panel("panel:ok", "Soiling"), "C-ok")
        self.assertEqual(top2.assessment.safety_grade, "C")
        self.assertEqual(uncertain_c.assessment.safety_grade, "C")
        self.assertIsNone(uncertain_gap.assessment.safety_grade)
        result = optimize_packed(
            [top2, uncertain_c, uncertain_gap, mapped],
            available_minutes=180,
        )
        self.assertEqual(_ids(result["selected_assets"]), ["C-ok"])
        excluded = {row["scenario_id"]: row["reason"] for row in result["excluded_assets"]}
        self.assertIn("C-top2", excluded)
        self.assertIn("C-unc", excluded)
        self.assertIn("top2", excluded["C-top2"].lower())
        self.assertIn("uncertain", excluded["C-unc"].lower())
        self.assertEqual(_ids(result["needs_review"]), ["NULL-unc"])
        self.assertEqual(result["selected_count_by_safety_grade"]["C"], 1)
        diagnostic_ids = set(_ids(result["diagnostic_review"]))
        self.assertEqual(diagnostic_ids, {"C-top2", "C-unc", "NULL-unc"})
        for row in result["diagnostic_review"]:
            self.assertIsNone(row["assumed_inspection_minutes"])
            self.assertFalse(row["counts_toward_plan_minutes"])
        self.assertEqual(result["total_assumed_inspection_minutes"], result["selected_assets"][0]["assumed_inspection_minutes"])

    def test_circuit_assets_are_not_module_knapsack_items(self) -> None:
        result = optimize_safety_inspection(["S1", "S2", "S7"], available_minutes=180)
        self.assertEqual(result["selected_assets"], [])
        self.assertEqual({row["scenario_id"] for row in result["urgent_review"]}, {"S1", "S7"})
        excluded = _ids(result["excluded_assets"])
        self.assertIn("S2", excluded)
        self.assertIn("S1", excluded)
        self.assertIn("S7", excluded)

    def test_operating_path_does_not_reference_true_label_or_report(self) -> None:
        files = [
            BACKEND / "app" / "safety" / "optimize.py",
            BACKEND / "app" / "safety" / "serialize.py",
            BACKEND / "app" / "routers" / "safety.py",
        ]
        for path in files:
            text = path.read_text(encoding="utf-8")
            self.assertNotIn("raptor_maps", text)
            self.assertNotIn("simulated_impact", text)
            self.assertNotIn("total_simulated_impact", text)
            self.assertNotIn("kwdc_per_module", text)
            tree = ast.parse(text)
            for node in ast.walk(tree):
                if isinstance(node, ast.Name):
                    self.assertNotEqual(node.id, "true_label", msg=path.name)
                if isinstance(node, ast.Attribute):
                    self.assertNotEqual(node.attr, "true_label", msg=path.name)
                if isinstance(node, ast.Constant) and node.value == "true_label":
                    self.fail(f"{path.name} contains true_label literal")


if __name__ == "__main__":
    unittest.main()
