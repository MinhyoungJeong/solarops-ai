"""Field confirmation persistence. Uses a temporary store, not the server file."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.safety import confirmations
from app.safety.scenarios import compose_worklist


class ConfirmationStoreTests(unittest.TestCase):
    def setUp(self) -> None:
        self._previous = confirmations.STORE_PATH
        self.store = Path("backend/data/_test_field_confirmations.json")
        confirmations.STORE_PATH = self.store
        self.client = TestClient(app)

    def tearDown(self) -> None:
        confirmations.STORE_PATH = self._previous
        self.store.unlink(missing_ok=True)

    def _signature(self) -> list[tuple]:
        worklist = compose_worklist(("S4", "S5", "S6"))
        rows = []
        for queue in (worklist.urgent, worklist.inspection, worklist.review, worklist.excluded):
            for item in queue:
                rows.append(
                    (
                        item.scenario_id,
                        item.queue,
                        item.rank,
                        item.assessment.safety_grade,
                        item.inspection_priority,
                        item.recommended_action,
                    )
                )
        return rows

    def test_save_get_correct_reset_and_ranks_stay_put(self) -> None:
        before = self._signature()
        created = self.client.put(
            "/api/safety/confirmations/S5",
            json={"user_class": "Vegetation"},
        )
        self.assertEqual(created.status_code, 200)
        body = created.json()
        self.assertEqual(body["status"], "field_verified")
        self.assertEqual(body["user_class"], "Vegetation")
        self.assertFalse(body["mismatch"])
        self.assertEqual(body["ai_predicted_class"], "Vegetation")
        self.assertEqual(body["ai_cp_status"], "top2")

        outside = self.client.put(
            "/api/safety/confirmations/S5",
            json={"user_class": "Cracking"},
        )
        self.assertEqual(outside.status_code, 200)
        corrected = outside.json()
        self.assertEqual(corrected["user_class"], "Cracking")
        self.assertTrue(corrected["mismatch"])
        self.assertIn("CP 후보 집합 밖", corrected["updated_action"])
        self.assertEqual(corrected["ai_predicted_class"], "Vegetation")
        self.assertEqual(corrected["confirmed_at"], body["confirmed_at"])

        fetched = self.client.get("/api/safety/confirmations/S5")
        self.assertEqual(fetched.status_code, 200)
        self.assertEqual(fetched.json()["confirmation"]["user_class"], "Cracking")
        stored = json.loads(self.store.read_text(encoding="utf-8"))
        self.assertEqual(stored["records"]["S5"]["user_class"], "Cracking")
        self.assertNotIn("candidate_set", stored["records"]["S5"])

        worklist = self.client.post(
            "/api/safety/worklist",
            json={"scenario_ids": ["S4", "S5", "S6"]},
        )
        self.assertEqual(worklist.status_code, 200)
        payload = worklist.json()
        s5 = next(item for item in payload["review"] if item["scenario_id"] == "S5")
        self.assertEqual(s5["queue"], "review")
        self.assertIsNone(s5["rank"])
        self.assertEqual(s5["safety_grade"], "C")
        self.assertEqual(s5["field_confirmation"]["status"], "field_verified")
        self.assertNotEqual(s5["recommended_action"], s5["field_confirmation"]["updated_action"])
        self.assertEqual(self._signature(), before)

        reset = self.client.delete("/api/safety/confirmations/S5")
        self.assertEqual(reset.status_code, 200)
        self.assertIsNone(reset.json()["confirmation"])
        again = self.client.get("/api/safety/confirmations/S5")
        self.assertIsNone(again.json()["confirmation"])
        self.assertEqual(self._signature(), before)


if __name__ == "__main__":
    unittest.main()
