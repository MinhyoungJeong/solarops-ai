"""SQLite storage: schema, transactions, history trim, follow-up keys, JSON import."""

from __future__ import annotations

import hashlib
import json
import sqlite3
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

from app import db
from app.json_migration import import_all, verify
from app.main import app
from app.safety import inspection_sessions
from db_helpers import TempDatabase

EXPECTED_TABLES = sorted(db.TABLES)
EXPECTED_INDEXES = {"idx_sessions_site_updated", "idx_execution_events", "uq_follow_up_title", "idx_follow_up_session"}


class SchemaTests(unittest.TestCase):
    def setUp(self) -> None:
        self.db = TempDatabase()

    def tearDown(self) -> None:
        self.db.close()

    def test_init_creates_directory_tables_indexes_and_pragmas(self) -> None:
        nested = self.db.dir / "nested" / "data" / "solarops.db"
        db.init_db(nested)
        self.assertTrue(nested.exists())
        db.set_db_path(nested)
        with db.connect() as conn:
            # sqlite_sequence is SQLite's own table for AUTOINCREMENT.
            self.assertEqual(set(db.table_names(conn)) - {"sqlite_sequence"}, set(EXPECTED_TABLES))
            self.assertEqual(len(EXPECTED_TABLES), 11)
            indexes = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type = 'index'")}
            self.assertTrue(EXPECTED_INDEXES <= indexes)
            self.assertEqual(conn.execute("PRAGMA foreign_keys").fetchone()[0], 1)
            self.assertEqual(conn.execute("PRAGMA journal_mode").fetchone()[0], "wal")
            self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], db.SCHEMA_VERSION)
        with db.transaction() as conn:
            self.assertEqual(conn.execute("PRAGMA foreign_keys").fetchone()[0], 1)

    def test_init_is_repeatable(self) -> None:
        db.init_db()
        db._initialized.clear()
        db.init_db()
        with db.connect() as conn:
            self.assertEqual(len(set(db.table_names(conn)) - {"sqlite_sequence"}), 11)

    def test_constraints_are_enforced(self) -> None:
        with self.assertRaises(sqlite3.IntegrityError):
            with db.transaction() as conn:
                conn.execute(
                    "INSERT INTO work_status (scenario_id, work_status, updated_at) VALUES ('S1', 'closed', 'x')"
                )
        with self.assertRaises(sqlite3.IntegrityError):
            with db.transaction() as conn:
                conn.execute("INSERT INTO session_scenarios (session_id, scenario_id, position) VALUES ('nope', 'S1', 0)")


class StoreBehaviourTests(unittest.TestCase):
    def setUp(self) -> None:
        self.db = TempDatabase()
        self.client = TestClient(app)

    def tearDown(self) -> None:
        self.db.close()

    def _plan(self, selected: list) -> str:
        created = self.client.post(
            "/api/safety/inspection-sessions",
            json={"site_id": "daejeon-a", "scenario_ids": ["S1", "S3", "S4"]},
        )
        session_id = created.json()["session_id"]
        self.client.put(f"/api/safety/inspection-sessions/{session_id}", json={"selected_ids": selected})
        self.assertEqual(self.client.post(f"/api/safety/inspection-sessions/{session_id}/submit").status_code, 200)
        return session_id

    def test_session_lists_newest_first_and_planned_includes_submitted(self) -> None:
        first = self.client.post("/api/safety/inspection-sessions", json={"site_id": "daejeon-a", "scenario_ids": ["S1"]})
        second = self.client.post("/api/safety/inspection-sessions", json={"site_id": "daejeon-a", "scenario_ids": ["S3"]})
        self.client.put(f"/api/safety/inspection-sessions/{first.json()['session_id']}", json={"step": 2})
        listed = self.client.get("/api/safety/inspection-sessions", params={"site_id": "daejeon-a"}).json()["sessions"]
        self.assertEqual(
            [item["session_id"] for item in listed],
            [first.json()["session_id"], second.json()["session_id"]],
        )
        with db.transaction() as conn:
            conn.execute(
                "UPDATE inspection_sessions SET status = 'submitted' WHERE session_id = ?",
                (second.json()["session_id"],),
            )
        planned = self.client.get("/api/safety/inspection-sessions", params={"status": "planned"}).json()["sessions"]
        self.assertEqual([item["session_id"] for item in planned], [second.json()["session_id"]])
        self.assertEqual(planned[0]["status"], "submitted")

    def test_failed_write_rolls_back_the_whole_save(self) -> None:
        created = self.client.post(
            "/api/safety/inspection-sessions",
            json={"site_id": "daejeon-a", "scenario_ids": ["S1", "S3"]},
        ).json()
        session_id = created["session_id"]
        with mock.patch.object(inspection_sessions, "_store_plan_rows", side_effect=RuntimeError("disk")):
            with self.assertRaises(RuntimeError):
                inspection_sessions.save_session(session_id, {"step": 3, "selected_ids": ["S3"]})
        after = self.client.get(f"/api/safety/inspection-sessions/{session_id}").json()
        self.assertEqual(after["step"], 1)
        self.assertEqual(after["selected_ids"], [])
        self.assertEqual(after["updated_at"], created["updated_at"])

    def test_event_history_keeps_latest_forty_with_dense_positions(self) -> None:
        session_id = self._plan(["S3"])
        stages = ["safety", "panel"] * 23  # 46 stage changes, 46 events
        for stage in stages:
            response = self.client.put(f"/api/safety/field-execution/{session_id}/S3", json={"stage": stage})
            self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(len(body["events"]), 40)
        listed = self.client.get("/api/safety/field-execution", params={"session_id": session_id}).json()["records"]
        self.assertEqual(listed[0]["events"], body["events"])
        self.assertEqual(set(listed[0]), set(body))
        with db.connect() as conn:
            positions = [
                row[0]
                for row in conn.execute(
                    "SELECT position FROM field_execution_events WHERE session_id = ? ORDER BY position",
                    (session_id,),
                )
            ]
        self.assertEqual(positions, list(range(40)))
        # Same stage again: no new stage event.
        same = self.client.put(f"/api/safety/field-execution/{session_id}/S3", json={"stage": "panel"})
        self.assertEqual(same.json()["events"], body["events"])

    def test_follow_up_title_is_unique_in_the_database(self) -> None:
        session_id = self._plan(["S3"])
        self.client.put(f"/api/safety/field-execution/{session_id}/S3", json={"stage": "recording", "field_follow_up": True})
        created = self.client.post(
            "/api/safety/follow-ups",
            json={"session_id": session_id, "scenario_id": "S3", "title": "Re-check Connector"},
        ).json()
        again = self.client.post(
            "/api/safety/follow-ups",
            json={"session_id": session_id, "scenario_id": "S3", "title": "  re-check   connector "},
        ).json()
        self.assertEqual(again["task_id"], created["task_id"])
        self.assertEqual(again["title"], "Re-check Connector")
        with self.assertRaises(sqlite3.IntegrityError):
            with db.transaction() as conn:
                conn.execute(
                    """
                    INSERT INTO follow_up_tasks (task_id, session_id, scenario_id, report_id, title, title_key,
                      detail, assignee, due_at, status, result_note, created_at, updated_at)
                    VALUES ('other', ?, 'S3', 'r', 't', 're-check connector', '', '', NULL, 'todo', '', 'x', 'x')
                    """,
                    (session_id,),
                )
        self.assertEqual(len(self.client.get("/api/safety/follow-ups", params={"session_id": session_id}).json()["tasks"]), 1)

    def test_session_delete_cascades_but_keeps_global_records(self) -> None:
        session_id = self._plan(["S3"])
        self.client.put(f"/api/safety/field-execution/{session_id}/S3", json={"stage": "recording", "field_follow_up": True})
        self.client.post("/api/safety/follow-ups", json={"session_id": session_id, "scenario_id": "S3", "title": "x"})
        self.client.put("/api/safety/work-status/S3", json={"work_status": "in_progress"})
        self.client.put("/api/safety/confirmations/S3", json={"user_class": "Diode"})
        with db.transaction() as conn:
            conn.execute("DELETE FROM inspection_sessions WHERE session_id = ?", (session_id,))
        with db.connect() as conn:
            for table in db.TABLES:
                if table in ("work_status", "field_confirmations"):
                    self.assertEqual(conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0], 1, table)
                else:
                    self.assertEqual(conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0], 0, table)


def _write_json(path: Path, records: dict) -> None:
    path.write_text(json.dumps({"records": records}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _digest(folder: Path) -> dict:
    return {item.name: hashlib.sha256(item.read_bytes()).hexdigest() for item in sorted(folder.glob("*.json"))}


SESSION_A = "a" * 32
SESSION_B = "b" * 32
T0 = "2026-12-08T01:00:00.000000+00:00"
T1 = "2026-12-09T04:02:00.000000+00:00"


def _legacy_files(folder: Path) -> None:
    _write_json(
        folder / "inspection_sessions.json",
        {
            SESSION_A: {
                "session_id": SESSION_A,
                "site_id": "daejeon-a",
                "scenario_ids": ["S1", "S3", "S4"],
                "started_at": T0,
                "updated_at": T1,
                "submitted_at": T1,
                "status": "planned",
                "step": 4,
                "asset_index": 1,
                "review_index": 2,
                "focus": "urgent",
                "return_to_review": True,
                "urgent_responses": {"S1": "handed_off"},
                "drafts": {
                    "S3": {
                        "user_class": "Diode",
                        "needs_follow_up": True,
                        "note": "connector",
                        "follow_up_needed": False,
                        "class_saved": True,
                        "status_saved": False,
                    }
                },
                "weather": {
                    "condition": "CLEAR",
                    "period": "AM",
                    "temperature_c": 3.5,
                    "humidity": 40.0,
                    "wind_ms": 1.2,
                    "rainfall_mm": None,
                },
                "planning_mode": "ai",
                "selected_ids": ["S3", "S1"],
                "execution_order": ["S1", "S3"],
                "plan_assignee": "Arim Hyun",
                "instructions": {
                    "S1": {
                        "request_note": "아크 확인",
                        "extra_check": False,
                        "manager_note": "",
                        "assignee": "현장 A",
                        "task_type": "safety_response",
                        "selection_reason": "urgent",
                    }
                },
            },
            # Saved before planning fields existed.
            SESSION_B: {
                "session_id": SESSION_B,
                "site_id": "daejeon-b",
                "scenario_ids": ["S5"],
                "started_at": T0,
                "updated_at": T0,
                "submitted_at": None,
                "status": "submitted",
                "step": 4,
                "asset_index": 0,
                "review_index": 0,
                "focus": "review",
                "return_to_review": False,
                "urgent_responses": {},
                "drafts": {},
                "weather": None,
            },
        },
    )
    _write_json(
        folder / "work_status.json",
        {
            "S1": {"scenario_id": "S1", "work_status": "done", "updated_at": T1},
            "S9": {"scenario_id": "S9", "work_status": "closed", "updated_at": T1},
        },
    )
    _write_json(
        folder / "field_confirmations.json",
        {"S5": {"scenario_id": "S5", "user_class": "Vegetation", "confirmed_at": T0, "updated_at": T1}},
    )
    events = [{"at": f"2026-12-09T00:{index:02d}:00+00:00", "kind": "safety" if index % 2 else "panel", "message": f"m{index}"} for index in range(45)]
    _write_json(
        folder / "field_execution.json",
        {
            f"{SESSION_A}:S3": {
                "key": f"{SESSION_A}:S3",
                "session_id": SESSION_A,
                "scenario_id": "S3",
                "stage": "completed",
                "started_at": T0,
                "completed_at": T1,
                "updated_at": T1,
                "delay_minutes": 30,
                "delay_reason": "추가 검사",
                "findings_note": "다이오드 열",
                "action_taken": "접속 확인",
                "field_follow_up": True,
                "report_registered_at": T1,
                "events": events,
            },
            "missing-session:S1": {"key": "missing-session:S1", "stage": "accepted", "updated_at": T1, "events": []},
        },
    )
    _write_json(
        folder / "follow_up_tasks.json",
        {
            "t1": {
                "task_id": "t1",
                "session_id": SESSION_A,
                "scenario_id": "S3",
                "report_id": f"rpt_{SESSION_A}_S3",
                "title": "접속 재확인",
                "title_key": "접속 재확인",
                "detail": "",
                "assignee": "담당 A",
                "due_at": None,
                "status": "in_progress",
                "result_note": "재촬영 예정",
                "created_at": T0,
                "updated_at": T1,
            },
            "t2": {
                "task_id": "t2",
                "session_id": SESSION_A,
                "scenario_id": "S3",
                "title": "  접속   재확인 ",
                "status": "todo",
                "created_at": T1,
                "updated_at": T1,
            },
        },
    )


class JsonMigrationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.db = TempDatabase()
        _legacy_files(self.db.dir)
        self.before = _digest(self.db.dir)
        self.client = TestClient(app)

    def tearDown(self) -> None:
        self.db.close()

    def test_first_start_imports_and_api_returns_the_same_records(self) -> None:
        session = self.client.get(f"/api/safety/inspection-sessions/{SESSION_A}").json()
        self.assertEqual(session["selected_ids"], ["S3", "S1"])
        self.assertEqual(session["execution_order"], ["S1", "S3"])
        self.assertEqual(session["weather"]["temperature_c"], 3.5)
        self.assertIsNone(session["weather"]["rainfall_mm"])
        self.assertTrue(session["drafts"]["S3"]["class_saved"])
        self.assertEqual(session["instructions"]["S1"]["assignee"], "현장 A")
        legacy = self.client.get(f"/api/safety/inspection-sessions/{SESSION_B}").json()
        self.assertEqual(legacy["status"], "submitted")
        self.assertEqual(legacy["planning_mode"], "manual")
        self.assertEqual(legacy["selected_ids"], [])
        self.assertEqual(legacy["instructions"], {})

        records = self.client.get("/api/safety/field-execution", params={"session_id": SESSION_A}).json()["records"]
        self.assertEqual(len(records), 1)
        self.assertEqual(len(records[0]["events"]), 40)
        self.assertEqual(records[0]["events"][0]["message"], "m5")
        self.assertEqual(records[0]["key"], f"{SESSION_A}:S3")
        tasks = self.client.get("/api/safety/follow-ups").json()["tasks"]
        self.assertEqual([task["task_id"] for task in tasks], ["t1"])
        self.assertEqual(self.client.get("/api/safety/confirmations/S5").json()["confirmation"]["user_class"], "Vegetation")

        with db.connect() as conn:
            problems = verify(conn, self.db.dir)
        # Only the two records the schema cannot hold: an orphan execution and a duplicate title.
        self.assertEqual(len(problems), 2, problems)
        self.assertTrue(any("missing-session:S1" in item for item in problems))
        self.assertTrue(any("follow_up t2" in item for item in problems))
        self.assertEqual(_digest(self.db.dir), self.before)

    def test_import_again_adds_no_duplicates(self) -> None:
        db.init_db()
        counts = {table: len(self.db.rows(table)) for table in db.TABLES}
        with db.transaction() as conn:
            report = import_all(conn, self.db.dir)
        self.assertEqual({table: len(self.db.rows(table)) for table in db.TABLES}, counts)
        self.assertEqual(sum(item.inserted for item in report.files.values()), 0)
        self.assertEqual(counts["inspection_sessions"], 2)
        self.assertEqual(counts["work_status"], 1)
        self.assertEqual(counts["field_execution_events"], 40)
        self.assertEqual(_digest(self.db.dir), self.before)

    def test_deleted_record_is_not_imported_again_on_restart(self) -> None:
        self.assertEqual(self.client.delete("/api/safety/confirmations/S5").status_code, 200)
        db._initialized.clear()  # what a process restart looks like
        db.init_db()
        self.assertIsNone(self.client.get("/api/safety/confirmations/S5").json()["confirmation"])


class MissingJsonTests(unittest.TestCase):
    def setUp(self) -> None:
        self.db = TempDatabase()

    def tearDown(self) -> None:
        self.db.close()

    def test_missing_empty_and_broken_files_start_with_empty_tables(self) -> None:
        (self.db.dir / "work_status.json").write_text("", encoding="utf-8")
        (self.db.dir / "field_confirmations.json").write_text("{not json", encoding="utf-8")
        (self.db.dir / "follow_up_tasks.json").write_text('{"records": []}', encoding="utf-8")
        db.init_db()
        for table in db.TABLES:
            self.assertEqual(self.db.rows(table), [], table)
        with db.connect() as conn:
            report = import_all(conn, self.db.dir)
        self.assertTrue(any("invalid JSON" in item for item in report.warnings))
        self.assertTrue(any("no 'records' object" in item for item in report.warnings))


if __name__ == "__main__":
    unittest.main()
