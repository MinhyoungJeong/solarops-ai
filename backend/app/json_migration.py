"""Move the former JSON stores into SQLite, and check the result.

The backend runs ``import_all`` once, inside the transaction that first creates
the database (``app.db.init_db``). It can also be run by hand:

    cd backend
    python -m app.json_migration              # create/open the DB, then verify against the JSON files
    python -m app.json_migration --import     # also import JSON records that are not in the DB yet

Rules
- The JSON files are only read. They are never modified, moved, or deleted.
- A missing, empty, or unreadable file counts as no records (with a warning).
- A record whose primary key is already in the database is skipped, so running
  the import again does not create duplicates.
- Values the schema cannot hold are normalized the same way the API reads them
  (for example a missing session status reads as ``active``); each change is
  listed as a warning.
"""

from __future__ import annotations

import argparse
import json
import logging
import sqlite3
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional

LEGACY_FILES = {
    "sessions": "inspection_sessions.json",
    "work_status": "work_status.json",
    "confirmations": "field_confirmations.json",
    "executions": "field_execution.json",
    "follow_ups": "follow_up_tasks.json",
}

WORK_STATUSES = ("todo", "in_progress", "done", "cancelled")
STAGES = ("accepted", "safety", "panel", "recording", "completed")
EVENT_KINDS = STAGES + ("delay", "report")
MAX_EVENTS = 40


@dataclass
class FileReport:
    name: str
    found: bool = False
    read: int = 0
    inserted: int = 0
    already_present: int = 0
    skipped: int = 0


@dataclass
class MigrationReport:
    files: Dict[str, FileReport] = field(default_factory=dict)
    warnings: List[str] = field(default_factory=list)

    def file(self, name: str) -> FileReport:
        if name not in self.files:
            self.files[name] = FileReport(name)
        return self.files[name]

    def warn(self, message: str) -> None:
        self.warnings.append(message)

    def lines(self) -> List[str]:
        out = []
        for item in self.files.values():
            if not item.found:
                out.append(f"{item.name}: not found (no records)")
                continue
            out.append(
                f"{item.name}: read {item.read}, inserted {item.inserted}, "
                f"already in database {item.already_present}, skipped {item.skipped}"
            )
        out.extend(f"warning: {message}" for message in self.warnings)
        return out

    def log(self, logger: logging.Logger) -> None:
        if not any(item.found for item in self.files.values()):
            logger.info("SQLite initialized. No legacy JSON files to import.")
            return
        # One-time event: logged at WARNING so it shows in the default uvicorn output.
        logger.warning("SQLite initialized. Legacy JSON files imported (the JSON files were not changed):")
        for line in self.lines():
            logger.warning("  %s", line)
        logger.warning("  Check with: python -m app.json_migration")


def _read_records(path: Path, report: MigrationReport) -> Dict[str, dict]:
    entry = report.file(path.name)
    if not path.exists():
        return {}
    entry.found = True
    try:
        text = path.read_text(encoding="utf-8-sig")
    except OSError as exc:
        report.warn(f"{path.name}: cannot be read ({exc}); treated as empty")
        return {}
    if not text.strip():
        return {}
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as exc:
        report.warn(f"{path.name}: invalid JSON ({exc}); treated as empty")
        return {}
    records = payload.get("records", {}) if isinstance(payload, dict) else None
    if not isinstance(records, dict):
        report.warn(f"{path.name}: no 'records' object; treated as empty")
        return {}
    cleaned = {}
    for key, value in records.items():
        if isinstance(value, dict):
            cleaned[str(key)] = value
        else:
            report.warn(f"{path.name}: record {key!r} is not an object; skipped")
            entry.skipped += 1
    entry.read = len(cleaned)
    return cleaned


def _exists(conn: sqlite3.Connection, table: str, where: str, params: tuple) -> bool:
    return conn.execute(f"SELECT 1 FROM {table} WHERE {where} LIMIT 1", params).fetchone() is not None


def _text(value: object, limit: Optional[int] = None) -> str:
    text = "" if value is None else str(value)
    return text if limit is None else text[:limit]


def _unique(values: object) -> list:
    if not isinstance(values, list):
        return []
    return list(dict.fromkeys(str(item) for item in values))


# --- sessions ------------------------------------------------------------------


def _session_record(session_id: str, raw: dict, report: MigrationReport) -> dict:
    from app.safety import inspection_sessions as sessions

    where = f"inspection_sessions.json[{session_id}]"
    status = raw.get("status") or "active"
    if status not in ("active", "planned", "submitted"):
        report.warn(f"{where}: status {status!r} is not recognized; stored as 'active'")
        status = "active"
    try:
        step = int(raw.get("step", 4 if status != "active" else 1))
    except (TypeError, ValueError):
        step = 0
    if step not in (1, 2, 3, 4):
        fallback = 4 if status != "active" else 1
        report.warn(f"{where}: step {raw.get('step')!r} is out of range; stored as {fallback}")
        step = fallback

    def index(name: str) -> int:
        try:
            value = int(raw.get(name) or 0)
        except (TypeError, ValueError):
            value = -1
        if value < 0:
            report.warn(f"{where}: {name} {raw.get(name)!r} is invalid; stored as 0")
            value = 0
        return value

    focus = raw.get("focus") or "all"
    if focus not in sessions.FOCUSES:
        report.warn(f"{where}: focus {focus!r} is not recognized; stored as 'all'")
        focus = "all"
    try:
        weather = sessions._weather(raw.get("weather"))
    except (TypeError, ValueError):
        report.warn(f"{where}: weather has a non-numeric value; stored without weather")
        weather = None

    scenario_ids = _unique(raw.get("scenario_ids"))
    if isinstance(raw.get("scenario_ids"), list) and len(scenario_ids) != len(raw["scenario_ids"]):
        report.warn(f"{where}: duplicate scenario_ids removed")
    selected = _unique(raw.get("selected_ids"))
    raw_order = _unique(raw.get("execution_order"))
    order = [item for item in raw_order if item in selected]
    if len(order) != len(raw_order):
        report.warn(f"{where}: execution_order ids outside selected_ids were dropped")
    order += [item for item in selected if item not in order]

    instructions = {}
    raw_instructions = raw.get("instructions") if isinstance(raw.get("instructions"), dict) else {}
    for key, value in raw_instructions.items():
        source = dict(value) if isinstance(value, dict) else {}
        if str(source.get("task_type") or "") not in sessions.TASK_TYPES:
            report.warn(f"{where}: instruction {key} task_type {source.get('task_type')!r} not recognized; stored as ''")
            source["task_type"] = ""
        instructions[str(key)] = sessions._instruction(source)

    urgent = {}
    raw_urgent = raw.get("urgent_responses") if isinstance(raw.get("urgent_responses"), dict) else {}
    for key, value in raw_urgent.items():
        if value in sessions.URGENT_RESPONSES:
            urgent[str(key)] = value
        else:
            report.warn(f"{where}: urgent response {key}={value!r} is not recognized; skipped")

    drafts = {}
    raw_drafts = raw.get("drafts") if isinstance(raw.get("drafts"), dict) else {}
    for key, value in raw_drafts.items():
        drafts[str(key)] = sessions._draft(value)

    started_at = _text(raw.get("started_at") or raw.get("updated_at"))
    return {
        "session_id": session_id,
        "site_id": _text(raw.get("site_id")),
        "scenario_ids": scenario_ids,
        "started_at": started_at,
        "updated_at": _text(raw.get("updated_at") or started_at),
        "submitted_at": raw.get("submitted_at") or None,
        "status": status,
        "step": step,
        "asset_index": index("asset_index"),
        "review_index": index("review_index"),
        "focus": focus,
        "return_to_review": bool(raw.get("return_to_review")),
        "urgent_responses": urgent,
        "drafts": drafts,
        "weather": weather,
        "planning_mode": raw.get("planning_mode") if raw.get("planning_mode") in sessions.PLANNING_MODES else "manual",
        "selected_ids": selected,
        "execution_order": order,
        "plan_assignee": _text(raw.get("plan_assignee"), 80),
        "instructions": instructions,
    }


def _import_sessions(conn: sqlite3.Connection, data_dir: Path, report: MigrationReport) -> None:
    from app.safety import inspection_sessions as sessions

    path = data_dir / LEGACY_FILES["sessions"]
    entry = report.file(path.name)
    for key, raw in _read_records(path, report).items():
        session_id = key
        if _exists(conn, "inspection_sessions", "session_id = ?", (session_id,)):
            entry.already_present += 1
            continue
        record = _session_record(session_id, raw, report)
        sessions._store_header(conn, record)
        sessions._store_scenarios(conn, session_id, record["scenario_ids"])
        sessions._store_plan_rows(conn, record)
        entry.inserted += 1


# --- work status and confirmations ----------------------------------------------


def _import_work_status(conn: sqlite3.Connection, data_dir: Path, report: MigrationReport) -> None:
    path = data_dir / LEGACY_FILES["work_status"]
    entry = report.file(path.name)
    for key, raw in _read_records(path, report).items():
        scenario_id = key
        status = raw.get("work_status")
        if status not in WORK_STATUSES:
            # The API already reads an unknown value as 'todo', which is the same as no row.
            report.warn(f"{path.name}[{scenario_id}]: work_status {status!r} is not recognized; skipped (reads as todo)")
            entry.skipped += 1
            continue
        if _exists(conn, "work_status", "scenario_id = ?", (scenario_id,)):
            entry.already_present += 1
            continue
        conn.execute(
            "INSERT INTO work_status (scenario_id, work_status, updated_at) VALUES (?, ?, ?)",
            (scenario_id, status, _text(raw.get("updated_at"))),
        )
        entry.inserted += 1


def _import_confirmations(conn: sqlite3.Connection, data_dir: Path, report: MigrationReport) -> None:
    path = data_dir / LEGACY_FILES["confirmations"]
    entry = report.file(path.name)
    for key, raw in _read_records(path, report).items():
        scenario_id = key
        user_class = _text(raw.get("user_class"))
        if not user_class.strip():
            report.warn(f"{path.name}[{scenario_id}]: empty user_class; skipped")
            entry.skipped += 1
            continue
        if _exists(conn, "field_confirmations", "scenario_id = ?", (scenario_id,)):
            entry.already_present += 1
            continue
        updated_at = _text(raw.get("updated_at") or raw.get("confirmed_at"))
        conn.execute(
            "INSERT INTO field_confirmations (scenario_id, user_class, confirmed_at, updated_at) VALUES (?, ?, ?, ?)",
            (scenario_id, user_class, _text(raw.get("confirmed_at") or updated_at), updated_at),
        )
        entry.inserted += 1


# --- field execution -----------------------------------------------------------


def _execution_ids(key: str, raw: dict) -> tuple:
    session_part, _, scenario_part = key.partition(":")
    return _text(raw.get("session_id") or session_part), _text(raw.get("scenario_id") or scenario_part)


def _import_executions(conn: sqlite3.Connection, data_dir: Path, report: MigrationReport) -> None:
    path = data_dir / LEGACY_FILES["executions"]
    entry = report.file(path.name)
    for key, raw in _read_records(path, report).items():
        session_id, scenario_id = _execution_ids(key, raw)
        where = f"{path.name}[{key}]"
        if not session_id or not scenario_id:
            report.warn(f"{where}: key has no session_id/scenario_id; skipped")
            entry.skipped += 1
            continue
        if _exists(conn, "field_executions", "session_id = ? AND scenario_id = ?", (session_id, scenario_id)):
            entry.already_present += 1
            continue
        if not _exists(conn, "inspection_sessions", "session_id = ?", (session_id,)):
            report.warn(f"{where}: session {session_id} does not exist; skipped")
            entry.skipped += 1
            continue
        stage = raw.get("stage")
        if stage not in STAGES:
            report.warn(f"{where}: stage {stage!r} is not recognized; skipped")
            entry.skipped += 1
            continue
        if not _exists(
            conn, "session_selected_assets", "session_id = ? AND scenario_id = ?", (session_id, scenario_id)
        ):
            report.warn(f"{where}: asset is not in the session's selected assets; imported as is")
        delay = raw.get("delay_minutes")
        try:
            delay = None if delay in (None, "") else int(delay)
        except (TypeError, ValueError):
            delay = -1
        if delay is not None and delay < 0:
            report.warn(f"{where}: delay_minutes {raw.get('delay_minutes')!r} is invalid; stored as null")
            delay = None
        updated_at = _text(raw.get("updated_at"))
        conn.execute(
            """
            INSERT INTO field_executions (
              session_id, scenario_id, stage, started_at, completed_at, updated_at, delay_minutes,
              delay_reason, findings_note, action_taken, field_follow_up, report_registered_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                session_id,
                scenario_id,
                stage,
                raw.get("started_at") or None,
                raw.get("completed_at") or None,
                updated_at,
                delay,
                _text(raw.get("delay_reason"), 500),
                _text(raw.get("findings_note"), 2000),
                _text(raw.get("action_taken"), 2000),
                1 if raw.get("field_follow_up") else 0,
                raw.get("report_registered_at") or None,
            ),
        )
        events = []
        for item in raw.get("events") or []:
            if not isinstance(item, dict) or item.get("kind") not in EVENT_KINDS:
                report.warn(f"{where}: event {item!r} is not recognized; skipped")
                continue
            events.append(item)
        conn.executemany(
            """
            INSERT INTO field_execution_events (session_id, scenario_id, position, at, kind, message)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            [
                (session_id, scenario_id, position, _text(item.get("at")), item["kind"], _text(item.get("message")))
                for position, item in enumerate(events[-MAX_EVENTS:])
            ],
        )
        entry.inserted += 1


# --- follow-ups --------------------------------------------------------------------


def _import_follow_ups(conn: sqlite3.Connection, data_dir: Path, report: MigrationReport) -> None:
    from app.safety.follow_ups import _title_key

    path = data_dir / LEGACY_FILES["follow_ups"]
    entry = report.file(path.name)
    for key, raw in _read_records(path, report).items():
        task_id = _text(raw.get("task_id") or key)
        where = f"{path.name}[{task_id}]"
        if _exists(conn, "follow_up_tasks", "task_id = ?", (task_id,)):
            entry.already_present += 1
            continue
        session_id = _text(raw.get("session_id"))
        scenario_id = _text(raw.get("scenario_id"))
        if not _exists(conn, "inspection_sessions", "session_id = ?", (session_id,)):
            report.warn(f"{where}: session {session_id!r} does not exist; skipped")
            entry.skipped += 1
            continue
        title = _text(raw.get("title")).strip()[:120]
        if not title:
            report.warn(f"{where}: empty title; skipped")
            entry.skipped += 1
            continue
        title_key = _title_key(title)
        duplicate = conn.execute(
            "SELECT task_id FROM follow_up_tasks WHERE session_id = ? AND scenario_id = ? AND title_key = ?",
            (session_id, scenario_id, title_key),
        ).fetchone()
        if duplicate is not None:
            report.warn(f"{where}: same title as task {duplicate[0]} for this session and asset; skipped")
            entry.skipped += 1
            continue
        status = raw.get("status") or "todo"
        if status not in WORK_STATUSES:
            report.warn(f"{where}: status {status!r} is not recognized; stored as 'todo'")
            status = "todo"
        created_at = _text(raw.get("created_at") or raw.get("updated_at"))
        conn.execute(
            """
            INSERT INTO follow_up_tasks (
              task_id, session_id, scenario_id, report_id, title, title_key, detail, assignee,
              due_at, status, result_note, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                task_id,
                session_id,
                scenario_id,
                _text(raw.get("report_id") or f"rpt_{session_id}_{scenario_id}"),
                title,
                title_key,
                _text(raw.get("detail"), 2000),
                _text(raw.get("assignee"), 80),
                _text(raw.get("due_at"), 40) or None,
                status,
                _text(raw.get("result_note"), 2000),
                created_at,
                _text(raw.get("updated_at") or created_at),
            ),
        )
        entry.inserted += 1


def import_all(conn: sqlite3.Connection, data_dir: Path) -> MigrationReport:
    """Import every legacy file. The caller owns the transaction.

    Sessions go first because executions and follow-ups reference them.
    """

    report = MigrationReport()
    data_dir = Path(data_dir)
    _import_sessions(conn, data_dir, report)
    _import_work_status(conn, data_dir, report)
    _import_confirmations(conn, data_dir, report)
    _import_executions(conn, data_dir, report)
    _import_follow_ups(conn, data_dir, report)
    return report


# --- verification -------------------------------------------------------------------


def verify(conn: sqlite3.Connection, data_dir: Path) -> List[str]:
    """Compare each JSON record with what the API now returns from SQLite.

    Returns a list of differences. Values normalized during import (listed as
    warnings by ``import_all``) show up here as differences too.
    """

    from app.safety import field_execution, follow_ups, inspection_sessions

    data_dir = Path(data_dir)
    quiet = MigrationReport()
    problems: List[str] = []

    def compare(where: str, expected: dict, actual: Optional[dict], keys) -> None:
        if actual is None:
            problems.append(f"{where}: missing in database")
            return
        for name in keys:
            if expected.get(name) != actual.get(name):
                problems.append(f"{where}.{name}: JSON {expected.get(name)!r} != DB {actual.get(name)!r}")

    for session_id, raw in _read_records(data_dir / LEGACY_FILES["sessions"], quiet).items():
        expected = inspection_sessions.present_session(
            {
                "scenario_ids": [],
                "urgent_responses": {},
                "drafts": {},
                "weather": None,
                "submitted_at": None,
                **raw,
                "session_id": session_id,
            }
        )
        stored = inspection_sessions._load(conn, session_id)
        actual = None if stored is None else inspection_sessions.present_session(stored)
        compare(f"session {session_id}", expected, actual, [key for key in expected if key != "session_id"])

    for scenario_id, raw in _read_records(data_dir / LEGACY_FILES["work_status"], quiet).items():
        row = conn.execute("SELECT work_status, updated_at FROM work_status WHERE scenario_id = ?", (scenario_id,)).fetchone()
        if raw.get("work_status") not in WORK_STATUSES:
            if row is not None:
                problems.append(f"work_status {scenario_id}: invalid JSON value but a row exists")
            continue
        compare(f"work_status {scenario_id}", raw, None if row is None else dict(row), ("work_status", "updated_at"))

    for scenario_id, raw in _read_records(data_dir / LEGACY_FILES["confirmations"], quiet).items():
        row = conn.execute(
            "SELECT user_class, confirmed_at, updated_at FROM field_confirmations WHERE scenario_id = ?", (scenario_id,)
        ).fetchone()
        compare(f"confirmation {scenario_id}", raw, None if row is None else dict(row), ("user_class", "confirmed_at", "updated_at"))

    for key, raw in _read_records(data_dir / LEGACY_FILES["executions"], quiet).items():
        session_id, scenario_id = _execution_ids(key, raw)
        row = conn.execute(
            "SELECT * FROM field_executions WHERE session_id = ? AND scenario_id = ?", (session_id, scenario_id)
        ).fetchone()
        actual = None if row is None else field_execution._record(conn, row)
        expected = {
            **raw,
            "key": f"{session_id}:{scenario_id}",
            "field_follow_up": bool(raw.get("field_follow_up")),
            "events": [
                {"at": item.get("at"), "kind": item.get("kind"), "message": item.get("message")}
                for item in (raw.get("events") or [])
                if isinstance(item, dict)
            ][-MAX_EVENTS:],
        }
        keys = [name for name in actual or {} if name not in ("session_id", "scenario_id")]
        compare(f"field_execution {key}", expected, actual, keys)

    for key, raw in _read_records(data_dir / LEGACY_FILES["follow_ups"], quiet).items():
        task_id = _text(raw.get("task_id") or key)
        row = conn.execute("SELECT * FROM follow_up_tasks WHERE task_id = ?", (task_id,)).fetchone()
        actual = None if row is None else follow_ups._record(row)
        compare(f"follow_up {task_id}", {**raw, "task_id": task_id}, actual, [c for c in follow_ups._COLUMNS if c in raw])

    return problems


def main(argv: Optional[list] = None) -> int:
    from app import db

    parser = argparse.ArgumentParser(description="Import the legacy JSON stores into SQLite and verify them.")
    parser.add_argument("--db", help="SQLite file (default: backend/data/solarops.db)")
    parser.add_argument("--data-dir", help="Folder with the legacy JSON files (default: the database folder)")
    parser.add_argument(
        "--import",
        dest="do_import",
        action="store_true",
        help="Import JSON records that are not in the database yet. Without it, only verify.",
    )
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")

    if args.db:
        db.set_db_path(args.db)
    path = db.init_db()
    data_dir = Path(args.data_dir) if args.data_dir else path.parent
    print(f"database: {path}")
    print(f"JSON folder: {data_dir}")

    if args.do_import:
        with db.transaction() as conn:
            report = import_all(conn, data_dir)
        for line in report.lines():
            print(line)

    with db.connect() as conn:
        counts = {table: conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] for table in db.TABLES}
        problems = verify(conn, data_dir)
    print("rows: " + ", ".join(f"{table}={count}" for table, count in counts.items()))
    if problems:
        print(f"verification: {len(problems)} difference(s)")
        for line in problems:
            print(f"  {line}")
        return 1
    print("verification: every JSON record matches the database")
    return 0


if __name__ == "__main__":
    sys.exit(main())
