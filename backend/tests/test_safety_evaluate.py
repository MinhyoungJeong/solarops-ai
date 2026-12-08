"""Safety-grade tests. Expected grades live here, not in scenario inputs."""

from __future__ import annotations

import unittest
from dataclasses import replace

from app.safety.dto import (
    AssetSnapshot,
    ChannelObservation,
    ElectricalObservation,
    ThermalPrediction,
)
from app.safety.evaluate import evaluate_safety
from app.safety.scenarios import evaluate_scenario, get_scenario, list_scenario_ids

# Verification table from docs/phase3b-scenario-design.md §7.
EXPECTED_GRADE = {
    "S1": "A",
    "S2": "C",
    "S3": "B",
    "S4": "B",
    "S5": "C",
    "S6": None,
    "S7": "A",
    "S8": "B",
}

REQUIRED_INFO_GAP = {
    "S1": ("virtual_bind",),
    "S2": ("thermal_not_measured",),
    "S3": ("virtual_bind",),
    "S4": ("power_loss_unavailable",),
    "S5": ("virtual_bind",),
    "S6": ("thermal_uncertain", "arc_not_measured"),
    "S7": (),
    "S8": ("virtual_bind",),
}


def _thermal_only_hotspot() -> AssetSnapshot:
    return AssetSnapshot(
        asset_id="panel:TEST-THERMAL-ONLY",
        asset_type="panel",
        thermal=ThermalPrediction(
            predicted_class="Hot-Spot",
            candidate_set=("Hot-Spot",),
            uncertainty_status="single",
            model_name="swin_tiny_e0",
            model_version="test",
            top1_prob=0.9,
            message="Hot-Spot",
            provenance="measured",
        ),
        electrical=ElectricalObservation(pattern="not_measured", provenance="simulated"),
        arc=None,
        insulation=ChannelObservation(status="not_measured", provenance="simulated"),
        ground=ChannelObservation(status="not_measured", provenance="simulated"),
        power_loss_ratio=None,
        binding_provenance="measured",
    )


class ScenarioGradeTests(unittest.TestCase):
    def test_catalog_keeps_original_eight_first(self) -> None:
        ids = list_scenario_ids()
        self.assertEqual(ids[:8], ("S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"))
        self.assertEqual(len(ids), len(set(ids)))

    def test_expected_grades_from_design_table(self) -> None:
        computed = {
            sid: evaluate_scenario(sid).safety_grade for sid in EXPECTED_GRADE
        }
        self.assertEqual(computed, EXPECTED_GRADE)

    def test_scenario_inputs_do_not_store_grades(self) -> None:
        snapshot = get_scenario("S1")
        self.assertFalse(hasattr(snapshot, "safety_grade"))
        self.assertFalse(hasattr(snapshot, "expected_safety_grade"))

    def test_required_info_gap_codes(self) -> None:
        for sid, required in REQUIRED_INFO_GAP.items():
            gap = evaluate_scenario(sid).info_gap
            for code in required:
                self.assertIn(code, gap, msg=f"{sid} missing {code} in {gap}")

    def test_arc_positive_is_grade_a(self) -> None:
        result = evaluate_scenario("S1")
        self.assertEqual(result.safety_grade, "A")
        self.assertEqual(result.asset_scope, "circuit")
        self.assertTrue(any("lab_label" in line for line in result.rationale))
        self.assertTrue(any("탐지 결과가 아님" in line for line in result.rationale))
        self.assertTrue(any("화재 원인으로 단정하지 않음" in line for line in result.rationale))
        self.assertTrue(
            any(item.method == "emergency_arc_check" for item in result.recommended_inspections)
        )

    def test_thermal_normal_plus_open_circuit_is_b(self) -> None:
        result = evaluate_scenario("S8")
        self.assertEqual(result.safety_grade, "B")
        snapshot = get_scenario("S8")
        self.assertEqual(snapshot.thermal.predicted_class, "No-Anomaly")
        self.assertEqual(snapshot.electrical.pattern, "open_circuit")
        self.assertTrue(
            any(item.method == "electrical_over_thermal_normal" for item in result.recommended_inspections)
        )

    def test_thermal_fault_plus_open_circuit_is_b(self) -> None:
        self.assertEqual(evaluate_scenario("S3").safety_grade, "B")
        self.assertEqual(get_scenario("S3").electrical.pattern, "open_circuit")

    def test_s5_shading_is_performance_not_safety_b(self) -> None:
        snapshot = get_scenario("S5")
        self.assertEqual(snapshot.electrical.pattern, "shading")
        self.assertEqual(snapshot.thermal.predicted_class, "Vegetation")
        result = evaluate_scenario("S5")
        self.assertEqual(result.safety_grade, "C")
        joined = " ".join(result.rationale)
        self.assertIn("성능 저하", joined)
        self.assertNotIn("safety-severe", joined)

    def test_thermal_only_keeps_info_gap_and_is_not_emergency(self) -> None:
        result = evaluate_safety(_thermal_only_hotspot())
        self.assertNotEqual(result.safety_grade, "A")
        self.assertNotEqual(result.safety_grade, "B")
        self.assertIn("electrical_not_measured", result.info_gap)
        self.assertIn("arc_not_measured", result.info_gap)
        self.assertTrue(any("미수신을 아크 없음으로 처리하지 않음" in line for line in result.rationale))

    def test_uncertain_does_not_raise_grade(self) -> None:
        result = evaluate_scenario("S6")
        self.assertIsNone(result.safety_grade)
        self.assertIn("thermal_uncertain", result.info_gap)
        self.assertTrue(any("상향에 사용하지 않음" in line for line in result.rationale))
        self.assertTrue(any(item.method == "thermal_retake" for item in result.recommended_inspections))

    def test_arc_not_measured_is_not_negative(self) -> None:
        snapshot = get_scenario("S6")
        self.assertIsNone(snapshot.arc)
        result = evaluate_safety(snapshot)
        self.assertIn("arc_not_measured", result.info_gap)
        self.assertNotIn("아크 상태=negative", " ".join(result.rationale))

    def test_circuit_arc_not_attributed_as_panel_fire_cause(self) -> None:
        result = evaluate_scenario("S1")
        joined = " ".join(result.rationale)
        self.assertIn("회로 단위", joined)
        self.assertNotIn("PV-6957이 화재", joined)
        self.assertNotIn("화재 확률", joined)
        for item in result.recommended_inspections:
            if item.method == "emergency_arc_check":
                self.assertEqual(item.asset_type, "circuit")

    def test_same_input_same_output(self) -> None:
        first = evaluate_scenario("S3")
        second = evaluate_scenario("S3")
        self.assertEqual(first, second)
        snapshot = get_scenario("S4")
        self.assertEqual(evaluate_safety(snapshot), evaluate_safety(snapshot))

    def test_s7_simulated_insulation_is_a(self) -> None:
        snapshot = get_scenario("S7")
        self.assertEqual(snapshot.asset_type, "circuit")
        self.assertEqual(snapshot.insulation.status, "positive")
        self.assertEqual(snapshot.insulation.provenance, "simulated")
        result = evaluate_scenario("S7")
        self.assertEqual(result.safety_grade, "A")
        self.assertEqual(result.asset_scope, "circuit")
        joined = " ".join(result.rationale)
        self.assertIn("simulated", joined)
        self.assertIn("특정 패널이 절연 불량의 원인이라고 단정하지 않음", joined)
        self.assertNotEqual(result.asset_id, "panel:PV-4057")
        for item in result.recommended_inspections:
            if item.method == "insulation_or_ground_check":
                self.assertEqual(item.asset_type, "circuit")

    def test_s4_short_circuit_is_not_arc_and_loss_stays_null(self) -> None:
        snapshot = get_scenario("S4")
        self.assertEqual(snapshot.electrical.pattern, "short_circuit")
        self.assertIsNone(snapshot.arc)
        result = evaluate_safety(snapshot)
        self.assertEqual(result.safety_grade, "B")
        self.assertIsNone(result.power_loss_ratio)
        self.assertIn("power_loss_unavailable", result.info_gap)

    def test_s1_arc_target_comes_from_json(self) -> None:
        snapshot = get_scenario("S1")
        self.assertEqual(snapshot.arc.target, 1.0)
        self.assertEqual(snapshot.arc.provenance, "lab_label")
        self.assertEqual(snapshot.arc.source_row, 41770)

    def test_null_grade_is_not_treated_as_safe(self) -> None:
        result = evaluate_scenario("S6")
        self.assertIsNone(result.safety_grade)
        self.assertTrue(any("정상으로 처리하지 않음" in line for line in result.rationale))

    def test_clipped_power_loss_is_rejected(self) -> None:
        snapshot = replace(get_scenario("S4"), power_loss_ratio=0.9)
        result = evaluate_safety(snapshot)
        self.assertIsNone(result.power_loss_ratio)


if __name__ == "__main__":
    unittest.main()
