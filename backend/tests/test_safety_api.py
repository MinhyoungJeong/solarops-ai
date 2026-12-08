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

    def test_worklist_uses_exclusive_queues(self) -> None:
        response = self.client.post(
            "/api/safety/worklist",
            json={"scenario_ids": ["S1", "S5", "S6", "S8"]},
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual([item["scenario_id"] for item in body["urgent"]], ["S1"])
        self.assertEqual([item["scenario_id"] for item in body["inspection"]], ["S8"])
        self.assertEqual([item["scenario_id"] for item in body["review"]], ["S6", "S5"])
        self.assertEqual(body["excluded"], [])
        self.assertEqual(body["summary"], {
            "total": 4,
            "urgent": 1,
            "inspection": 1,
            "review": 2,
            "excluded": 0,
        })
        self.assertIsNone(body["urgent"][0]["rank"])
        self.assertEqual(body["inspection"][0]["rank"], 1)
        self.assertEqual(body["inspection"][0]["inspection_priority"], "N/A")
        self.assertFalse(body["sampled"])
        self.assertNotIn("ranked", body)
        self.assertNotIn("needs_review", body)
        for queue in ("urgent", "inspection", "review", "excluded"):
            for item in body[queue]:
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
        body = first.json()
        placed = (
            len(body["urgent"])
            + len(body["inspection"])
            + len(body["review"])
            + len(body["excluded"])
        )
        self.assertEqual(placed, 3)

    def test_optimize_routes_are_removed(self) -> None:
        client = TestClient(app)
        safety = client.post(
            "/api/safety/optimize",
            json={"scenario_ids": ["S1"], "available_minutes": 180},
        )
        demo = client.post("/api/optimize", json={"available_minutes": 180})
        self.assertEqual(safety.status_code, 404)
        self.assertEqual(demo.status_code, 404)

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


if __name__ == "__main__":
    unittest.main()

