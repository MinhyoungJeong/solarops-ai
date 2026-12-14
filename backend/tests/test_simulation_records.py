"""Submitted-plan reports can be listed, and demo reset keeps the plans."""

from __future__ import annotations

import unittest

from fastapi.testclient import TestClient

from app.main import app
from db_helpers import TempDatabase


class SimulationRecordTests(unittest.TestCase):
    def setUp(self) -> None:
        self.db = TempDatabase()
        self.db.seed_global_records()
        self.client = TestClient(app)

    def tearDown(self) -> None:
        self.db.close()

    def _plan(self, site_id: str, selected: list) -> str:
        created = self.client.post(
            "/api/safety/inspection-sessions",
            json={"site_id": site_id, "scenario_ids": ["S1", "S3", "S4"]},
        )
        self.assertEqual(created.status_code, 200)
        session_id = created.json()["session_id"]
        saved = self.client.put(
            f"/api/safety/inspection-sessions/{session_id}",
            json={"selected_ids": selected, "plan_assignee": "Arim Hyun"},
        )
        self.assertEqual(saved.status_code, 200)
        submitted = self.client.post(f"/api/safety/inspection-sessions/{session_id}/submit")
        self.assertEqual(submitted.status_code, 200)
        return session_id

    def _report(self, session_id: str, scenario_id: str) -> None:
        saved = self.client.put(
            f"/api/safety/field-execution/{session_id}/{scenario_id}",
            json={
                "stage": "completed",
                "findings_note": "가상 현장 기록",
                "action_taken": "가상 조치",
                "field_follow_up": True,
                "register_report": True,
            },
        )
        self.assertEqual(saved.status_code, 200)
        self.client.put(f"/api/safety/work-status/{scenario_id}", json={"work_status": "done"})

    def test_reports_list_the_saved_simulation_and_reset_keeps_the_plan(self) -> None:
        session_id = self._plan("daejeon-a", ["S3"])
        self._report(session_id, "S3")
        follow = self.client.post(
            "/api/safety/follow-ups",
            json={"session_id": session_id, "scenario_id": "S3", "title": "추가 확인"},
        )
        self.assertEqual(follow.status_code, 200)

        listed = self.client.get("/api/safety/reports")
        self.assertEqual(listed.status_code, 200)
        reports = listed.json()["reports"]
        self.assertEqual(len(reports), 1)
        self.assertEqual(reports[0]["scenario_id"], "S3")
        self.assertEqual(reports[0]["site_id"], "daejeon-a")
        self.assertEqual(reports[0]["plan_assignee"], "Arim Hyun")
        self.assertTrue(reports[0]["field_follow_up"])
        self.assertEqual(reports[0]["report_id"], f"rpt_{session_id}_S3")

        other = self._plan("lab", ["S3"])
        self._report(other, "S3")
        kept = self.client.get("/api/safety/reports", params={"site_id": "lab"})
        self.assertEqual(len(kept.json()["reports"]), 1)

        reset = self.client.post("/api/safety/demo-reset")
        self.assertEqual(reset.status_code, 200)
        self.assertGreaterEqual(reset.json()["field_executions"], 1)
        self.assertEqual(self.client.get(f"/api/safety/inspection-sessions/{session_id}").status_code, 200)
        self.assertEqual(self.client.get(f"/api/safety/inspection-sessions/{other}").status_code, 200)
        remaining = self.client.get("/api/safety/reports").json()["reports"]
        self.assertEqual([item["session_id"] for item in remaining], [other])
        self.assertIsNone(self.db.row("work_status", scenario_id="S3"))
        self.assertIsNone(self.db.row("work_status", scenario_id="S4"))
        self.assertIsNone(self.db.row("field_confirmations", scenario_id="S4"))
        self.assertEqual(self.client.get("/api/safety/follow-ups", params={"session_id": session_id}).json()["tasks"], [])
        self.assertEqual(
            self.client.get("/api/safety/field-execution", params={"session_id": session_id}).json()["records"],
            [],
        )
