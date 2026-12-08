"""AI planning reads the stored worklist and does not change safety records."""

from __future__ import annotations

import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.safety import confirmations, inspection_sessions, work_status
from app.safety.queues import ordered_for_execution
from app.safety.scenarios import DEMO_SITE_SCENARIOS, compose_worklist


class InspectionPlanTests(unittest.TestCase):
    def setUp(self) -> None:
        self._session_path = inspection_sessions.STORE_PATH
        self.store = Path("backend/data/_test_inspection_plan.json")
        inspection_sessions.STORE_PATH = self.store
        self.status_before = Path(work_status.STORE_PATH).read_text(encoding="utf-8")
        self.confirmation_before = (
            Path(confirmations.STORE_PATH).read_text(encoding="utf-8")
            if Path(confirmations.STORE_PATH).exists()
            else ""
        )
        self.client = TestClient(app)

    def tearDown(self) -> None:
        inspection_sessions.STORE_PATH = self._session_path
        self.store.unlink(missing_ok=True)
        self.assertEqual(Path(work_status.STORE_PATH).read_text(encoding="utf-8"), self.status_before)
        confirmation_after = (
            Path(confirmations.STORE_PATH).read_text(encoding="utf-8")
            if Path(confirmations.STORE_PATH).exists()
            else ""
        )
        self.assertEqual(confirmation_after, self.confirmation_before)

    def _generate(self, site_id: str) -> dict:
        response = self.client.post(
            "/api/safety/inspection-plans/generate",
            json={"site_id": site_id, "scenario_ids": list(DEMO_SITE_SCENARIOS[site_id])},
        )
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_site_a_plan_uses_existing_risk_order(self) -> None:
        body = self._generate("daejeon-a")
        session = body["session"]
        order = session["execution_order"]
        self.assertEqual(order, ["S1", "A-ARC-150N", "S7", "S4", "S3", "S5"])
        self.assertEqual(session["selected_ids"], order)
        self.assertNotIn("S2", order)
        self.assertNotIn("A-ARC-NEG", order)
        self.assertLess(order.index("S4"), order.index("S3"))
        self.assertEqual(session["planning_mode"], "ai")
        self.assertEqual(session["status"], "active")
        self.assertEqual(session["urgent_responses"], {})
        self.assertEqual(session["plan_assignee"], "")
        self.assertEqual([stage["id"] for stage in body["stages"]], ["assets", "safety", "cp", "priority", "instructions", "plan"])
        self.assertTrue(all(stage["status"] == "completed" for stage in body["stages"]))
        by_id = {task["scenario_id"]: task for task in body["tasks"]}
        self.assertEqual(by_id["S1"]["task_type"], "safety_response")
        self.assertEqual(by_id["S1"]["phase"], 1)
        self.assertEqual(by_id["S3"]["task_type"], "panel_inspection")
        self.assertEqual(by_id["S4"]["task_type"], "diagnostic_review")
        self.assertEqual(by_id["S5"]["task_type"], "diagnostic_review")
        self.assertEqual(by_id["S5"]["phase"], 2)
        self.assertTrue(session["instructions"]["S4"]["extra_check"])
        self.assertTrue(session["instructions"]["S1"]["request_note"])

    def test_site_b_plan_differs_and_keeps_review_assets(self) -> None:
        body = self._generate("daejeon-b")
        session = body["session"]
        worklist = compose_worklist(DEMO_SITE_SCENARIOS["daejeon-b"])
        chosen = [item for group in (worklist.urgent, worklist.inspection, worklist.review) for item in group]
        expected = [item.scenario_id for item in ordered_for_execution(chosen)]
        excluded = [item.scenario_id for item in worklist.excluded]
        self.assertEqual(session["execution_order"], expected)
        self.assertIn("B-4662", session["execution_order"])
        self.assertTrue(set(session["execution_order"]).isdisjoint(excluded))
        self.assertNotIn("S1", session["execution_order"])
        self.assertNotEqual(session["execution_order"], ["S1", "A-ARC-150N", "S7", "S4", "S3", "S5"])

    def test_follow_up_draft_is_not_submitted(self) -> None:
        generated = self._generate("daejeon-a")
        source_id = generated["session"]["session_id"]
        submitted = self.client.post(f"/api/safety/inspection-sessions/{source_id}/submit")
        self.assertEqual(submitted.status_code, 200)
        self.assertEqual(submitted.json()["status"], "planned")
        draft = self.client.post(
            "/api/safety/inspection-plans/follow-up",
            json={"source_session_id": source_id, "scenario_ids": ["S5", "S1", "S4"]},
        )
        self.assertEqual(draft.status_code, 200, draft.text)
        body = draft.json()
        self.assertNotEqual(body["session_id"], source_id)
        self.assertEqual(body["status"], "active")
        self.assertEqual(body["planning_mode"], "manual")
        self.assertEqual(body["execution_order"], ["S1", "S4", "S5"])
        source = self.client.get(f"/api/safety/inspection-sessions/{source_id}")
        self.assertEqual(source.json()["status"], "planned")
        rejected = self.client.post(
            "/api/safety/inspection-plans/follow-up",
            json={"source_session_id": source_id, "scenario_ids": ["S2"]},
        )
        self.assertEqual(rejected.status_code, 400)
