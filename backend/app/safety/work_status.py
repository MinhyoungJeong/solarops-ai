"""Inspection work status. Separate from field confirmation and safety ranking.

A status is the field team's progress on a scenario. It is not an input to
safety grade, inspection priority, rank, queue, or Field Verified.

Stored in the SQLite table ``work_status`` (one row per scenario_id).
A missing row reads as ``todo``; rows are not created ahead of time.
"""

from __future__ import annotations

from datetime import datetime, timezone

from app import db
from app.safety.scenarios import get_scenario

WORK_STATUSES = ("todo", "in_progress", "done", "cancelled")
DEFAULT_STATUS = "todo"


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def work_status_for(scenario_id: str) -> str:
    with db.connect() as conn:
        row = conn.execute(
            "SELECT work_status FROM work_status WHERE scenario_id = ?",
            (scenario_id,),
        ).fetchone()
    if row is None:
        return DEFAULT_STATUS
    status = row["work_status"]
    if status not in WORK_STATUSES:
        return DEFAULT_STATUS
    return status


def save_work_status(scenario_id: str, status: str) -> dict:
    if status not in WORK_STATUSES:
        raise ValueError("work_status must be todo, in_progress, done, or cancelled")
    get_scenario(scenario_id)
    now = _now()
    with db.transaction() as conn:
        conn.execute(
            """
            INSERT INTO work_status (scenario_id, work_status, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT (scenario_id) DO UPDATE SET
              work_status = excluded.work_status,
              updated_at = excluded.updated_at
            """,
            (scenario_id, status, now),
        )
    return {"scenario_id": scenario_id, "work_status": status, "updated_at": now}
