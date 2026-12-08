"""Work status is stored apart from safety rank and field confirmation."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.safety import confirmations, work_status
from app.safety.scenarios import compose_worklist


class WorkStatusTests(unittest.TestCase):
    def setUp(self) -> None:
        self._status_path = work_status.STORE_PATH
        self._confirmation_path = confirmations.STORE_PATH
        self.status_store = Path("backend/data/_test_work_status.json")
        self.confirmation_store = Path("backend/data/_test_work_status_confirmations.json")
        work_status.STORE_PATH = self.status_store
        confirmations.STORE_PATH = self.confirmation_store
        self.client = TestClient(app)

    def tearDown(self) -> None:
        work_status.STORE_PATH = self._status_path
        confirmations.STORE_PATH = self._confirmation_path
        self.status_store.unlink(missing_ok=True)
        self.confirmation_store.unlink(missing_ok=True)

    def _signature(self) -> list[tuple]:
        worklist = compose_worklist(("S1", "S3"))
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
                    )
                )
        return rows

    def test_status_persists_without_changing_rank_or_confirmation(self) -> None:
        before = self._signature()
        initial = self.client.post("/api/safety/worklist", json={"scenario_ids": ["S1", "S3"]})
        self.assertEqual(initial.status_code, 200)
        urgent = initial.json()["urgent"][0]
        self.assertEqual(urgent["scenario_id"], "S1")
        self.assertEqual(urgent["work_status"], "todo")
        self.assertIsNone(urgent["field_confirmation"])

        saved = self.client.put(
            "/api/safety/work-status/S1",
            json={"work_status": "done"},
        )
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json()["work_status"], "done")

        again = self.client.post("/api/safety/worklist", json={"scenario_ids": ["S1", "S3"]})
        body = again.json()
        urgent = body["urgent"][0]
        self.assertEqual(urgent["work_status"], "done")
        self.assertEqual(urgent["safety_grade"], "A")
        self.assertIsNone(urgent["rank"])
        self.assertEqual(urgent["queue"], "urgent")
        self.assertIsNone(urgent["field_confirmation"])
        self.assertIsNone(self.client.get("/api/safety/confirmations/S1").json()["confirmation"])
        stored = json.loads(self.status_store.read_text(encoding="utf-8"))
        self.assertEqual(stored["records"]["S1"]["work_status"], "done")
        self.assertNotIn("user_class", stored["records"]["S1"])
        self.assertEqual(self._signature(), before)
        site_a = self.client.post("/api/safety/worklist", json={"scenario_ids": ["S3"]})
        priority = self.client.post("/api/safety/worklist", json={"scenario_ids": ["S3", "S6"]})
        self.assertEqual(site_a.json()["inspection"][0]["work_status"], "todo")
        priority_s3 = next(item for item in priority.json()["inspection"] if item["scenario_id"] == "S3")
        self.assertEqual(priority_s3["work_status"], "todo")
        self.assertEqual(priority_s3["queue"], site_a.json()["inspection"][0]["queue"])
        self.assertIsNone(priority_s3["field_confirmation"])

        rejected = self.client.put(
            "/api/safety/work-status/S1",
            json={"work_status": "closed"},
        )
        self.assertEqual(rejected.status_code, 400)


if __name__ == "__main__":
    unittest.main()
