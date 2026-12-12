"""Field execution and follow-ups stay out of work status and confirmations."""

from __future__ import annotations

import unittest

from fastapi.testclient import TestClient

from app.main import app
from db_helpers import TempDatabase


class FieldExecutionTests(unittest.TestCase):
    def setUp(self) -> None:
        self.db = TempDatabase()
        self.db.seed_global_records()
        self.status_before = self.db.rows("work_status")
        self.confirmation_before = self.db.rows("field_confirmations")
        self.client = TestClient(app)

    def tearDown(self) -> None:
        self.db.close()

    def _plan(self, selected):
        created = self.client.post(
            "/api/safety/inspection-sessions",
            json={"site_id": "daejeon-a", "scenario_ids": ["S1", "S3", "S4"]},
        )
        self.assertEqual(created.status_code, 200)
        session_id = created.json()["session_id"]
        saved = self.client.put(
            f"/api/safety/inspection-sessions/{session_id}",
            json={"selected_ids": selected, "plan_assignee": "담당 A"},
        )
        self.assertEqual(saved.status_code, 200)
        submitted = self.client.post(f"/api/safety/inspection-sessions/{session_id}/submit")
        self.assertEqual(submitted.status_code, 200)
        return session_id

    def test_plan_submit_does_not_accept_or_complete_work(self) -> None:
        empty = self.client.post(
            "/api/safety/inspection-sessions",
            json={"site_id": "daejeon-a", "scenario_ids": ["S3"]},
        )
        rejected = self.client.post(f"/api/safety/inspection-sessions/{empty.json()['session_id']}/submit")
        self.assertEqual(rejected.status_code, 400)

        session_id = self._plan(["S3"])
        listed = self.client.get("/api/safety/field-execution", params={"session_id": session_id})
        self.assertEqual(listed.json()["records"], [])
        self.assertEqual(self.db.rows("work_status"), self.status_before)

    def test_execution_is_scoped_to_the_plan_and_leaves_global_status(self) -> None:
        first = self._plan(["S3"])
        second = self._plan(["S3"])
        saved = self.client.put(
            f"/api/safety/field-execution/{first}/S3",
            json={"stage": "recording", "findings_note": "다이오드 열", "action_taken": "접속 확인", "field_follow_up": True},
        )
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json()["stage"], "recording")
        self.assertIsNotNone(saved.json()["started_at"])
        self.assertIsNone(saved.json()["completed_at"])

        other = self.client.get("/api/safety/field-execution", params={"session_id": second})
        self.assertEqual(other.json()["records"], [])
        outside = self.client.put(
            f"/api/safety/field-execution/{first}/S4",
            json={"stage": "accepted"},
        )
        self.assertEqual(outside.status_code, 400)

        done = self.client.put(
            f"/api/safety/field-execution/{first}/S3",
            json={
                "stage": "completed",
                "findings_note": "다이오드 열",
                "action_taken": "접속 확인",
                "field_follow_up": True,
                "delay_minutes": 30,
                "delay_reason": "추가 검사",
                "register_report": True,
            },
        )
        self.assertEqual(done.status_code, 200)
        kinds = [event["kind"] for event in done.json()["events"]]
        self.assertIn("recording", kinds)
        self.assertIn("completed", kinds)
        self.assertIn("delay", kinds)
        self.assertIn("report", kinds)
        self.assertIsNotNone(done.json()["report_registered_at"])

        created = self.client.post(
            "/api/safety/follow-ups",
            json={"session_id": first, "scenario_id": "S3", "title": "접속 재확인", "assignee": "담당 A"},
        )
        self.assertEqual(created.status_code, 200)
        again = self.client.post(
            "/api/safety/follow-ups",
            json={"session_id": first, "scenario_id": "S3", "title": "  접속   재확인 ", "assignee": "담당 A"},
        )
        self.assertEqual(again.json()["task_id"], created.json()["task_id"])
        updated = self.client.put(
            f"/api/safety/follow-ups/{created.json()['task_id']}",
            json={"status": "in_progress", "result_note": "재촬영 예정"},
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json()["status"], "in_progress")

        blocked = self.client.post(
            "/api/safety/follow-ups",
            json={"session_id": second, "scenario_id": "S3", "title": "접속 재확인"},
        )
        self.assertEqual(blocked.status_code, 400)
        self.assertEqual(self.db.rows("work_status"), self.status_before)
        confirmation_after = self.db.rows("field_confirmations")
        self.assertEqual(confirmation_after, self.confirmation_before)

    def test_circuit_record_does_not_clear_the_alarm(self) -> None:
        session_id = self._plan(["S1"])
        saved = self.client.put(
            f"/api/safety/field-execution/{session_id}/S1",
            json={"stage": "safety", "findings_note": "아크 경보 확인", "action_taken": "회로 안전 점검", "field_follow_up": True},
        )
        self.assertEqual(saved.status_code, 200)
        self.assertIn("회로", saved.json()["events"][-1]["message"])
        done = self.client.put(
            f"/api/safety/field-execution/{session_id}/S1",
            json={"stage": "completed", "findings_note": "아크 경보 확인", "action_taken": "회로 안전 점검", "field_follow_up": True, "register_report": True},
        )
        self.assertEqual(done.status_code, 200)
        self.assertIn("회로", done.json()["events"][-2]["message"])
        from app.safety.scenarios import compose_worklist

        urgent = compose_worklist(("S1",)).urgent[0]
        self.assertEqual(urgent.assessment.safety_grade, "A")
        self.assertEqual(urgent.queue, "urgent")
        self.assertEqual(self.db.rows("work_status"), self.status_before)
        confirmation_after = self.db.rows("field_confirmations")
        self.assertEqual(confirmation_after, self.confirmation_before)
