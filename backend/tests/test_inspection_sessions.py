"""Inspection sessions do not alter work status, confirmations, or ranks."""

from __future__ import annotations

import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.safety import confirmations, inspection_sessions, work_status
from app.safety.scenarios import compose_worklist


class InspectionSessionTests(unittest.TestCase):
    def setUp(self) -> None:
        self._session_path = inspection_sessions.STORE_PATH
        self.store = Path("backend/data/_test_inspection_sessions.json")
        inspection_sessions.STORE_PATH = self.store
        self.status_before = Path(work_status.STORE_PATH).read_text(encoding="utf-8")
        self.confirmation_before = (
            Path(confirmations.STORE_PATH).read_text(encoding="utf-8")
            if Path(confirmations.STORE_PATH).exists()
            else ""
        )
        self.client = TestClient(app)
        self.ranks_before = self._ranks()

    def tearDown(self) -> None:
        inspection_sessions.STORE_PATH = self._session_path
        self.store.unlink(missing_ok=True)

    def _ranks(self):
        worklist = compose_worklist(("S1", "S3", "S4", "B-4662"))
        return [
            (item.scenario_id, item.queue, item.rank, item.assessment.safety_grade, item.inspection_priority)
            for queue in (worklist.urgent, worklist.inspection, worklist.review, worklist.excluded)
            for item in queue
        ]

    def test_session_round_trip_leaves_safety_records_unchanged(self) -> None:
        created = self.client.post(
            "/api/safety/inspection-sessions",
            json={"site_id": "daejeon-a", "scenario_ids": ["S1", "S3", "S4"]},
        )
        self.assertEqual(created.status_code, 200)
        session_id = created.json()["session_id"]
        self.assertEqual(created.json()["status"], "active")

        saved = self.client.put(
            f"/api/safety/inspection-sessions/{session_id}",
            json={
                "step": 2,
                "asset_index": 1,
                "selected_ids": ["S3"],
                "plan_assignee": "현장 A",
                "instructions": {"S3": {"request_note": "다이오드 확인", "extra_check": True, "manager_note": "결과만 전달"}},
                "urgent_responses": {"S1": "handed_off"},
                "drafts": {
                    "S3": {
                        "user_class": "Diode",
                        "needs_follow_up": True,
                        "note": "connector",
                        "follow_up_needed": False,
                        "class_saved": False,
                        "status_saved": False,
                    }
                },
            },
        )
        self.assertEqual(saved.status_code, 200)
        body = saved.json()
        self.assertEqual(body["step"], 2)
        self.assertEqual(body["urgent_responses"]["S1"], "handed_off")
        self.assertFalse(body["drafts"]["S3"]["class_saved"])

        submitted = self.client.post(f"/api/safety/inspection-sessions/{session_id}/submit")
        self.assertEqual(submitted.status_code, 200)
        self.assertEqual(submitted.json()["status"], "planned")
        self.assertEqual(submitted.json()["selected_ids"], ["S3"])
        self.assertIsNotNone(submitted.json()["submitted_at"])

        edited = self.client.put(
            f"/api/safety/inspection-sessions/{session_id}",
            json={"step": 1},
        )
        self.assertEqual(edited.status_code, 400)

        self.assertEqual(Path(work_status.STORE_PATH).read_text(encoding="utf-8"), self.status_before)
        confirmation_after = (
            Path(confirmations.STORE_PATH).read_text(encoding="utf-8")
            if Path(confirmations.STORE_PATH).exists()
            else ""
        )
        self.assertEqual(confirmation_after, self.confirmation_before)
        self.assertEqual(self._ranks(), self.ranks_before)

        listed = self.client.get(
            "/api/safety/inspection-sessions",
            params={"site_id": "daejeon-a", "status": "active"},
        )
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(listed.json()["sessions"], [])

    def test_circuit_selection_keeps_order_separate_from_alarms(self) -> None:
        created = self.client.post(
            "/api/safety/inspection-sessions",
            json={"site_id": "daejeon-a", "scenario_ids": ["S1", "S3", "S4", "S2"]},
        )
        self.assertEqual(created.status_code, 200)
        self.assertEqual(created.json()["focus"], "all")
        session_id = created.json()["session_id"]
        saved = self.client.put(
            f"/api/safety/inspection-sessions/{session_id}",
            json={
                "focus": "urgent",
                "selected_ids": ["S3", "S1", "S4"],
                "execution_order": ["S4", "S1", "S3"],
                "plan_assignee": "현장 A",
                "instructions": {"S1": {"request_note": "아크 확인", "extra_check": False, "manager_note": "", "assignee": ""}},
            },
        )
        self.assertEqual(saved.status_code, 200)
        body = saved.json()
        self.assertEqual(body["selected_ids"], ["S3", "S1", "S4"])
        self.assertEqual(body["execution_order"], ["S4", "S1", "S3"])
        self.assertEqual(body["urgent_responses"], {})
        self.assertEqual(body["instructions"]["S1"]["assignee"], "")
        legacy = self.client.put(
            f"/api/safety/inspection-sessions/{session_id}",
            json={"focus": "inspection"},
        )
        self.assertEqual(legacy.status_code, 200)
        self.assertEqual(legacy.json()["execution_order"], ["S4", "S1", "S3"])
        rejected = self.client.put(
            f"/api/safety/inspection-sessions/{session_id}",
            json={"execution_order": ["S2"]},
        )
        self.assertEqual(rejected.status_code, 400)
        self.assertEqual(Path(work_status.STORE_PATH).read_text(encoding="utf-8"), self.status_before)
        self.assertEqual(self._ranks(), self.ranks_before)
