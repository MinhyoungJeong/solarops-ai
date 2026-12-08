"""Inspection queues replace the old A-then-B rank and the knapsack."""

from __future__ import annotations

import unittest
from dataclasses import replace

from app.safety.dto import AssetSnapshot, ElectricalObservation, ThermalPrediction
from app.safety.queues import VERIFIED_LOSS_METHOD, build_worklist_from_snapshots
from app.safety.scenarios import compose_worklist, list_scenario_ids


def _ids(items) -> list[str]:
    return [item.scenario_id for item in items]


def _panel(
    asset_id: str,
    label: str,
    *,
    loss: float | None = None,
    method: str | None = None,
    provenance: str | None = None,
    status: str = "single",
    electrical: ElectricalObservation | None = None,
) -> AssetSnapshot:
    return AssetSnapshot(
        asset_id=asset_id,
        asset_type="panel",
        thermal=ThermalPrediction(
            predicted_class=label,
            candidate_set=(label,) if status == "single" else (label, "Cell"),
            uncertainty_status=status,  # type: ignore[arg-type]
            model_name="swin_tiny_e0",
            model_version="test",
            top1_prob=0.9,
            message=label,
        ),
        electrical=electrical
        or ElectricalObservation(pattern="not_measured", provenance="simulated"),
        power_loss_ratio=loss,
        power_loss_method=method,
        power_loss_provenance=provenance,  # type: ignore[arg-type]
    )


class CatalogQueueTests(unittest.TestCase):
    def test_original_scenarios_keep_exclusive_queues(self) -> None:
        worklist = compose_worklist(("S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"))
        self.assertEqual(_ids(worklist.urgent), ["S1", "S7"])
        self.assertEqual(_ids(worklist.inspection), ["S3", "S8"])
        self.assertEqual(_ids(worklist.review), ["S4", "S6", "S5"])
        self.assertEqual(_ids(worklist.excluded), ["S2"])
        self.assertEqual([item.rank for item in worklist.inspection], [1, 2])
        self.assertTrue(all(item.rank is None for item in worklist.urgent))
        self.assertEqual(worklist.inspection[0].inspection_priority, "Medium")
        self.assertEqual(worklist.inspection[1].inspection_priority, "N/A")

    def test_demo_order_puts_b_low_before_c_high(self) -> None:
        worklist = compose_worklist(list_scenario_ids())
        inspection = _ids(worklist.inspection)
        self.assertLess(inspection.index("D-BLOW"), inspection.index("D-OFF"))
        self.assertLess(inspection.index("D-BLOW"), inspection.index("D-CR"))
        self.assertLess(inspection.index("S3"), inspection.index("D-BLOW"))
        self.assertEqual(
            inspection,
            [
                "S3",
                "D-BLOW",
                "C-SOIL-OC",
                "S8",
                "D-NA",
                "C-NA-OC",
                "D-CR",
                "D-OFF",
                "D-CM",
                "B-6225",
                "D-HS",
                "B-945",
                "B-951",
                "D-SH",
                "D-VG",
            ],
        )
        self.assertEqual(_ids(worklist.urgent), ["D-ARC", "S1", "A-ARC-150N", "S7"])
        self.assertIn("D-TOP", _ids(worklist.review))
        self.assertIn("D-UNC", _ids(worklist.review))
        cracking = next(item for item in worklist.inspection if item.scenario_id == "D-CR")
        self.assertEqual(cracking.inspection_priority, "High")
        self.assertIn("유리 파손", cracking.recommended_action)
        self.assertIn("절연 이상", cracking.recommended_action)


class SyntheticOrderTests(unittest.TestCase):
    def test_bare_ratio_does_not_reorder_verified_loss_does(self) -> None:
        low = _panel("panel:LOW", "Soiling", loss=0.9)
        high = _panel("panel:HIGH", "Soiling", loss=0.1)
        bare = build_worklist_from_snapshots([("low", low), ("high", high)])
        self.assertEqual(_ids(bare.inspection), ["high", "low"])

        verified_low = replace(
            low,
            power_loss_method=VERIFIED_LOSS_METHOD,
            power_loss_provenance="measured",
        )
        verified_high = replace(
            high,
            power_loss_method=VERIFIED_LOSS_METHOD,
            power_loss_provenance="measured",
        )
        verified = build_worklist_from_snapshots(
            [("low", verified_low), ("high", verified_high)]
        )
        self.assertEqual(_ids(verified.inspection), ["low", "high"])
        self.assertEqual(verified.inspection[0].verified_power_loss_ratio, 0.9)

    def test_grade_a_and_top2_stay_out_of_inspection(self) -> None:
        cracking = _panel("panel:CRACK", "Cracking")
        urgent = replace(
            cracking,
            arc=None,
            insulation=None,
        )
        from app.safety.dto import ArcObservation

        grade_a = replace(
            cracking,
            arc=ArcObservation(
                status="positive",
                provenance="lab_label",
                scope="circuit",
            ),
        )
        top2 = _panel("panel:TOP", "Cracking", status="top2")
        worklist = build_worklist_from_snapshots(
            [("a", grade_a), ("c", urgent), ("top", top2)]
        )
        self.assertEqual(_ids(worklist.urgent), ["a"])
        self.assertEqual(_ids(worklist.inspection), ["c"])
        self.assertEqual(_ids(worklist.review), ["top"])
        self.assertIsNone(worklist.urgent[0].rank)


if __name__ == "__main__":
    unittest.main()
