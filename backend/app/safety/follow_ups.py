"""Follow-up tasks created from a field result. Separate from work status.

Stored in the SQLite table ``follow_up_tasks``. The same session, asset, and
normalized title (``title_key``) returns the existing task instead of a new one;
the unique index ``uq_follow_up_title`` enforces this in the database too.
"""

from __future__ import annotations

import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Optional

from app import db
from app.safety.field_execution import list_execution
from app.safety.inspection_sessions import get_session

STATUSES = ("todo", "in_progress", "done", "cancelled")

_COLUMNS = (
    "task_id",
    "session_id",
    "scenario_id",
    "report_id",
    "title",
    "title_key",
    "detail",
    "assignee",
    "due_at",
    "status",
    "result_note",
    "created_at",
    "updated_at",
)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _title_key(title: str) -> str:
    return " ".join(title.strip().lower().split())


def _record(row: sqlite3.Row) -> dict:
    return {column: row[column] for column in _COLUMNS}


def _find_by_title(conn: sqlite3.Connection, session_id: str, scenario_id: str, key: str) -> Optional[dict]:
    row = conn.execute(
        f"SELECT {', '.join(_COLUMNS)} FROM follow_up_tasks WHERE session_id = ? AND scenario_id = ? AND title_key = ?",
        (session_id, scenario_id, key),
    ).fetchone()
    return None if row is None else _record(row)


def list_follow_ups(session_id: Optional[str] = None) -> list:
    query = f"SELECT {', '.join(_COLUMNS)} FROM follow_up_tasks"
    params: tuple = ()
    if session_id:
        query += " WHERE session_id = ?"
        params = (session_id,)
    query += " ORDER BY updated_at DESC, rowid"
    with db.connect() as conn:
        return [_record(row) for row in conn.execute(query, params)]


def create_follow_up(payload: dict) -> dict:
    session_id = str(payload.get("session_id") or "")
    scenario_id = str(payload.get("scenario_id") or "")
    title = str(payload.get("title") or "").strip()[:120]
    if not title:
        raise ValueError("title is required")
    session = get_session(session_id)
    if session.get("status") not in ("planned", "submitted"):
        raise ValueError("Follow-up tasks belong to a submitted plan")
    if scenario_id not in list(session.get("selected_ids") or []):
        raise ValueError("Asset is not in this inspection plan")
    execution = next((item for item in list_execution(session_id) if item.get("scenario_id") == scenario_id), None)
    if execution is None or not execution.get("field_follow_up"):
        raise ValueError("Follow-up requires a field result that needs another check")
    report_id = f"rpt_{session_id}_{scenario_id}"
    key = _title_key(title)
    try:
        with db.transaction() as conn:
            existing = _find_by_title(conn, session_id, scenario_id, key)
            if existing is not None:
                return existing
            now = _now()
            record = {
                "task_id": uuid.uuid4().hex,
                "session_id": session_id,
                "scenario_id": scenario_id,
                "report_id": report_id,
                "title": title,
                "title_key": key,
                "detail": str(payload.get("detail") or "")[:2000],
                "assignee": str(payload.get("assignee") or "")[:80],
                "due_at": str(payload.get("due_at") or "")[:40] or None,
                "status": "todo",
                "result_note": "",
                "created_at": now,
                "updated_at": now,
            }
            conn.execute(
                f"INSERT INTO follow_up_tasks ({', '.join(_COLUMNS)}) VALUES ({', '.join('?' for _ in _COLUMNS)})",
                tuple(record[column] for column in _COLUMNS),
            )
    except sqlite3.IntegrityError:
        # Another writer stored the same title first: return that task.
        with db.connect() as conn:
            existing = _find_by_title(conn, session_id, scenario_id, key)
        if existing is None:
            raise
        return existing
    return record


def update_follow_up(task_id: str, patch: dict) -> dict:
    with db.transaction() as conn:
        row = conn.execute(
            f"SELECT {', '.join(_COLUMNS)} FROM follow_up_tasks WHERE task_id = ?",
            (task_id,),
        ).fetchone()
        if row is None:
            raise KeyError(task_id)
        current = _record(row)
        status = str(patch.get("status", current["status"]))
        if status not in STATUSES:
            raise ValueError("status is invalid")
        updated = {
            **current,
            "status": status,
            "result_note": str(patch.get("result_note", current.get("result_note") or ""))[:2000],
            "assignee": str(patch.get("assignee", current.get("assignee") or ""))[:80],
            "due_at": (
                str(patch["due_at"])[:40] or None if "due_at" in patch else current.get("due_at")
            ),
            "detail": str(patch.get("detail", current.get("detail") or ""))[:2000],
            "updated_at": _now(),
        }
        conn.execute(
            """
            UPDATE follow_up_tasks
            SET status = ?, result_note = ?, assignee = ?, due_at = ?, detail = ?, updated_at = ?
            WHERE task_id = ?
            """,
            (
                updated["status"],
                updated["result_note"],
                updated["assignee"],
                updated["due_at"],
                updated["detail"],
                updated["updated_at"],
                task_id,
            ),
        )
    return updated
