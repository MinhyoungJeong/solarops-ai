from __future__ import annotations

import json
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.safety.scenarios import list_scenario_ids, sample_scenario_ids

FAKE_DETECTION = {
    "predicted_class": "Diode",
    "confidence": 0.9817,
    "top1": "Diode",
    "top1_prob": 0.9817,
    "candidate_set": ["Diode"],
    "set_size": 1,
    "display": "single",
    "shown_candidates": ["Diode"],
    "message": "Diode (확률 98%)",
    "reliability_tier": "high",
    "inference_model": "E0_swin_tiny",
    "inference_source": "torch",
}


class SafetyApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def test_list_scenarios(self) -> None:
        response = self.client.get("/api/safety/scenarios")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        ids = [item["scenario_id"] for item in body["scenarios"]]
        self.assertEqual(ids, list(list_scenario_ids()))
        for item in body["scenarios"]:
            self.assertIn(item["safety_grade"], ["A", "B", "C", None])
            self.assertIn("binding_provenance", item)
            self.assertIn("virtual_bind", item)
            self.assertIn("info_gap", item)

    def test_get_scenario_includes_sources_and_does_not_invent_loss(self) -> None:
        response = self.client.get("/api/safety/scenarios/S1")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["scenario_id"], "S1")
        self.assertTrue(body["virtual_bind"])
        self.assertEqual(body["input"]["arc"]["provenance"], "lab_label")
        self.assertEqual(body["input"]["arc"]["target"], 1.0)
        self.assertEqual(body["assessment"]["safety_grade"], "A")
        self.assertEqual(body["assessment"]["asset_scope"], "circuit")
        self.assertIsNone(body["input"]["performance"]["power_loss_ratio"])
        self.assertIsNone(body["assessment"]["performance"]["power_loss_ratio"])
        self.assertIn("lab_label", body["input"]["provenance"]["arc"])

    def test_s5_and_s8_response_contract(self) -> None:
        shading = self.client.get("/api/safety/scenarios/S5").json()
        self.assertEqual(shading["assessment"]["safety_grade"], "C")
        self.assertEqual(shading["input"]["electrical"]["pattern"], "shading")
        self.assertEqual(shading["input"]["provenance"]["electrical"], "virtual_bind")

        oc = self.client.get("/api/safety/scenarios/S8").json()
        self.assertEqual(oc["assessment"]["safety_grade"], "B")
        self.assertEqual(oc["input"]["thermal"]["predicted_class"], "No-Anomaly")
        self.assertEqual(oc["input"]["electrical"]["pattern"], "open_circuit")

    def test_s7_insulation_is_circuit_scope(self) -> None:
        body = self.client.get("/api/safety/scenarios/S7").json()
        self.assertEqual(body["assessment"]["safety_grade"], "A")
        self.assertEqual(body["assessment"]["asset_scope"], "circuit")
        self.assertEqual(body["input"]["asset_type"], "circuit")
        self.assertEqual(body["input"]["insulation"]["provenance"], "simulated")
        self.assertTrue(body["virtual_bind"])
        related_ids = [rel["asset_id"] for rel in body["input"]["related_assets"]]
        self.assertIn("panel:PV-4057", related_ids)

    def test_unknown_scenario_404(self) -> None:
        response = self.client.get("/api/safety/scenarios/S99")
        self.assertEqual(response.status_code, 404)

    def test_worklist_splits_abc_and_needs_review(self) -> None:
        response = self.client.post(
            "/api/safety/worklist",
            json={"scenario_ids": ["S1", "S5", "S6", "S8"]},
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        ranked_ids = [item["scenario_id"] for item in body["ranked"]]
        review_ids = [item["scenario_id"] for item in body["needs_review"]]
        self.assertEqual(ranked_ids, ["S1", "S8", "S5"])
        self.assertEqual(review_ids, ["S6"])
        self.assertEqual(body["ranked"][0]["assessment"]["safety_grade"], "A")
        self.assertEqual(body["ranked"][1]["assessment"]["safety_grade"], "B")
        self.assertEqual(body["ranked"][2]["assessment"]["safety_grade"], "C")
        self.assertIsNone(body["needs_review"][0]["assessment"]["safety_grade"])
        self.assertFalse(body["sampled"])
        for item in body["ranked"] + body["needs_review"]:
            self.assertIn("provenance", item["input"])
            self.assertIsNone(item["assessment"]["performance"]["power_loss_ratio"])

    def test_worklist_random_sample_uses_seed(self) -> None:
        first = self.client.post(
            "/api/safety/worklist",
            json={"sample_size": 3, "seed": 21},
        )
        second = self.client.post(
            "/api/safety/worklist",
            json={"sample_size": 3, "seed": 21},
        )
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.json(), second.json())
        self.assertEqual(first.json()["scenario_ids"], sample_scenario_ids(3, seed=21))
        self.assertTrue(first.json()["sampled"])
        self.assertEqual(first.json()["seed"], 21)
        self.assertEqual(len(first.json()["ranked"]) + len(first.json()["needs_review"]), 3)

    def test_worklist_rejects_both_or_neither(self) -> None:
        neither = self.client.post("/api/safety/worklist", json={})
        both = self.client.post(
            "/api/safety/worklist",
            json={"scenario_ids": ["S1"], "sample_size": 1, "seed": 1},
        )
        self.assertEqual(neither.status_code, 400)
        self.assertEqual(both.status_code, 400)

    def test_worklist_unknown_id_404(self) -> None:
        response = self.client.post(
            "/api/safety/worklist",
            json={"scenario_ids": ["S1", "nope"]},
        )
        self.assertEqual(response.status_code, 404)


class SafetyOptimizeApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def test_safety_inspection_optimize_endpoint(self) -> None:
        response = self.client.post(
            "/api/safety/optimize",
            json={
                "scenario_ids": ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"],
                "available_minutes": 180,
                "optimization_mode": "safety_inspection",
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["optimization_mode"], "safety_inspection")
        self.assertEqual(set(row["scenario_id"] for row in body["selected_assets"]), {"S3", "S8"})
        self.assertEqual({row["scenario_id"] for row in body["urgent_review"]}, {"S1", "S7"})
        self.assertEqual([row["scenario_id"] for row in body["needs_review"]], ["S6"])
        self.assertLessEqual(body["total_assumed_repair_minutes"], 180)
        self.assertEqual(body["total_assumed_inspection_minutes"], 60)
        self.assertEqual(body["selected_count_by_safety_grade"]["B"], 2)
        self.assertEqual({row["scenario_id"] for row in body["diagnostic_review"]}, {"S4", "S5", "S6"})
        self.assertEqual(body["provenance"]["repair_minutes"], "assumed")
        self.assertNotIn("impact", body["provenance"])
        self.assertNotIn("total_simulated_impact_kwdc", body)
        self.assertNotIn("raptor", json.dumps(body).lower())
        self.assertNotIn("kwdc", json.dumps(body).lower())
        self.assertIn("assumptions", body)
        for row in body["selected_assets"]:
            self.assertEqual(row["repair_minutes_provenance"], "assumed")
            self.assertNotIn("simulated_impact", row)
        detail = self.client.get("/api/safety/scenarios/S3").json()
        self.assertNotIn("simulated_impact", detail)
        self.assertIsNone(detail["assessment"]["performance"]["power_loss_ratio"])
        s8 = self.client.get("/api/safety/scenarios/S8").json()
        self.assertEqual(s8["assessment"]["safety_grade"], "B")
        self.assertNotIn("simulated_impact", s8)

    def test_optimize_rejects_both_or_neither(self) -> None:
        neither = self.client.post(
            "/api/safety/optimize",
            json={"available_minutes": 30, "optimization_mode": "safety_inspection"},
        )
        both = self.client.post(
            "/api/safety/optimize",
            json={
                "scenario_ids": ["S3"],
                "sample_size": 1,
                "seed": 1,
                "available_minutes": 30,
                "optimization_mode": "safety_inspection",
            },
        )
        self.assertEqual(neither.status_code, 400)
        self.assertEqual(both.status_code, 400)


class PanelsRegressionTests(unittest.TestCase):
    @patch("app.mock_data.infer_image", return_value=FAKE_DETECTION)
    def test_panels_list_unchanged(self, _mock) -> None:
        client = TestClient(app)
        response = client.get("/api/panels")
        self.assertEqual(response.status_code, 200)
        rows = response.json()
        self.assertEqual(len(rows), 14)
        first = rows[0]
        self.assertIn("id", first)
        self.assertIn("display", first)
        self.assertIn("candidate_set", first)
        self.assertNotIn("safety_grade", first)
        self.assertNotIn("info_gap", first)

    @patch("app.mock_data.infer_image", return_value=FAKE_DETECTION)
    def test_panel_detail_unchanged(self, _mock) -> None:
        client = TestClient(app)
        response = client.get("/api/panels/PV-1471")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["id"], "PV-1471")
        self.assertEqual(body["display"], "single")
        self.assertNotIn("safety_grade", body)


class OptimizeRegressionTests(unittest.TestCase):
    @patch("app.mock_data.infer_image", return_value=FAKE_DETECTION)
    def test_demo_optimize_contract_unchanged(self, _mock) -> None:
        client = TestClient(app)
        response = client.post("/api/optimize", json={"available_minutes": 180})
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertIn("selected_panels", body)
        self.assertIn("total_recovery_kw", body)
        self.assertTrue(body["energy_is_simulated"])
        self.assertNotIn("simulated_impact", body)
        self.assertNotIn("urgent_review", body)


if __name__ == "__main__":
    unittest.main()

