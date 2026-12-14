"""Field execution for one inspection plan.

Records are keyed by session_id and scenario_id. They do not read or write
work status, field confirmations, safety grades, or model outputs.
A completed stage is not a repair and does not clear an alarm.

Stored in SQLite: ``field_executions`` (one row per session and asset) and
``field_execution_events`` (history, the latest 40 per record). The API record
keeps its former shape, including ``key`` and ``events``.
"""

from __future__ import annotations

import sqlite3
from datetime import datetime, timezone
from typing import Optional

from app import db
from app.safety.inspection_sessions import get_session
from app.safety.scenarios import get_scenario

STAGES = ("accepted", "safety", "panel", "recording", "completed")
MAX_EVENTS = 40


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _key(session_id: str, scenario_id: str) -> str:
    return f"{session_id}:{scenario_id}"


def _label(scenario_id: str) -> tuple:
    snapshot = get_scenario(scenario_id)
    asset_id = str(snapshot.asset_id)
    if ":" in asset_id:
        asset_id = asset_id.split(":", 1)[1]
    return asset_id, snapshot.asset_type


def _message(stage: str, scenario_id: str, delay_minutes: Optional[int]) -> str:
    asset_id, asset_type = _label(scenario_id)
    if stage == "accepted":
        return "담당자가 점검 업무를 접수했습니다."
    if stage == "safety":
        if asset_type == "circuit":
            return "담당자가 회로 안전 상태를 확인하고 있습니다."
        return f"담당자가 {asset_id} 안전 상태를 확인하고 있습니다."
    if stage == "panel":
        return f"{asset_id} 패널의 점검을 시작했습니다."
    if stage == "recording":
        noun = "회로" if asset_type == "circuit" else "패널"
        return f"담당자가 {asset_id} {noun}의 점검 결과를 기록하고 있습니다."
    if stage == "completed":
        noun = "회로" if asset_type == "circuit" else "패널"
        return f"담당자가 {asset_id} {noun}의 점검을 완료했습니다."
    if stage == "delay":
        minutes = delay_minutes if delay_minutes is not None else 0
        return f"추가 검사로 예상보다 {minutes}분 더 소요될 예정입니다."
    return "점검 보고서가 등록되었습니다."


# --- storage ---------------------------------------------------------------


def _events(conn: sqlite3.Connection, session_id: str, scenario_id: str) -> list:
    return [
        {"at": item["at"], "kind": item["kind"], "message": item["message"]}
        for item in conn.execute(
            """
            SELECT at, kind, message FROM field_execution_events
            WHERE session_id = ? AND scenario_id = ?
            ORDER BY position, event_id
            """,
            (session_id, scenario_id),
        )
    ]


def _record(conn: sqlite3.Connection, row: sqlite3.Row) -> dict:
    session_id = row["session_id"]
    scenario_id = row["scenario_id"]
    return {
        "key": _key(session_id, scenario_id),
        "session_id": session_id,
        "scenario_id": scenario_id,
        "stage": row["stage"],
        "started_at": row["started_at"],
        "completed_at": row["completed_at"],
        "updated_at": row["updated_at"],
        "delay_minutes": row["delay_minutes"],
        "delay_reason": row["delay_reason"],
        "findings_note": row["findings_note"],
        "action_taken": row["action_taken"],
        "field_follow_up": bool(row["field_follow_up"]),
        "report_registered_at": row["report_registered_at"],
        "events": _events(conn, session_id, scenario_id),
    }


def _append_events(conn: sqlite3.Connection, session_id: str, scenario_id: str, new_events: list) -> None:
    """Add events after the current last position, then keep only the latest MAX_EVENTS.

    When the history overflows, the smallest positions are removed and the rest
    are renumbered from 0.
    """

    if not new_events:
        return
    last = conn.execute(
        "SELECT MAX(position) FROM field_execution_events WHERE session_id = ? AND scenario_id = ?",
        (session_id, scenario_id),
    ).fetchone()[0]
    start = 0 if last is None else int(last) + 1
    conn.executemany(
        """
        INSERT INTO field_execution_events (session_id, scenario_id, position, at, kind, message)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        [
            (session_id, scenario_id, start + index, event["at"], event["kind"], event["message"])
            for index, event in enumerate(new_events)
        ],
    )
    rows = conn.execute(
        """
        SELECT event_id FROM field_execution_events
        WHERE session_id = ? AND scenario_id = ?
        ORDER BY position, event_id
        """,
        (session_id, scenario_id),
    ).fetchall()
    overflow = len(rows) - MAX_EVENTS
    if overflow <= 0:
        return
    conn.executemany(
        "DELETE FROM field_execution_events WHERE event_id = ?",
        [(item[0],) for item in rows[:overflow]],
    )
    # Renumber the remaining events from 0.
    conn.executemany(
        "UPDATE field_execution_events SET position = ? WHERE event_id = ?",
        [(index, item[0]) for index, item in enumerate(rows[overflow:])],
    )


# --- API operations ----------------------------------------------------------


def list_execution(session_id: str) -> list:
    with db.connect() as conn:
        rows = conn.execute(
            "SELECT * FROM field_executions WHERE session_id = ? ORDER BY updated_at, rowid",
            (session_id,),
        ).fetchall()
        return [_record(conn, row) for row in rows]


def save_execution(session_id: str, scenario_id: str, patch: dict) -> dict:
    session = get_session(session_id)
    if session.get("status") not in ("planned", "submitted"):
        raise ValueError("Field results belong to a submitted plan")
    if scenario_id not in list(session.get("selected_ids") or []):
        raise ValueError("Asset is not in this inspection plan")
    stage = str(patch.get("stage") or "")
    if stage not in STAGES:
        raise ValueError("stage is invalid")
    delay_raw = patch.get("delay_minutes", None)
    delay_minutes = None if delay_raw in (None, "") else int(delay_raw)
    if delay_minutes is not None and delay_minutes < 0:
        raise ValueError("delay_minutes must be zero or greater")
    delay_reason = str(patch.get("delay_reason") or "")[:500]
    findings_note = str(patch.get("findings_note") or "")[:2000]
    action_taken = str(patch.get("action_taken") or "")[:2000]
    field_follow_up = bool(patch.get("field_follow_up"))
    register_report = bool(patch.get("register_report"))
    if register_report and stage != "completed":
        raise ValueError("A report is registered after the inspection is completed")

    now = _now()
    key = _key(session_id, scenario_id)
    with db.transaction() as conn:
        row = conn.execute(
            "SELECT * FROM field_executions WHERE session_id = ? AND scenario_id = ?",
            (session_id, scenario_id),
        ).fetchone()
        current = (
            _record(conn, row)
            if row is not None
            else {
                "key": key,
                "session_id": session_id,
                "scenario_id": scenario_id,
                "stage": "",
                "started_at": None,
                "completed_at": None,
                "report_registered_at": None,
                "events": [],
            }
        )
        events = list(current.get("events") or [])
        new_events = []
        previous = current.get("stage") or ""
        if stage != previous:
            new_events.append({"at": now, "kind": stage, "message": _message(stage, scenario_id, delay_minutes)})
        previous_delay = current.get("delay_minutes")
        if delay_minutes is not None and (delay_minutes != previous_delay or delay_reason != (current.get("delay_reason") or "")):
            new_events.append({"at": now, "kind": "delay", "message": _message("delay", scenario_id, delay_minutes)})
        report_at = current.get("report_registered_at")
        if register_report and not report_at:
            report_at = now
            new_events.append({"at": now, "kind": "report", "message": _message("report", scenario_id, delay_minutes)})
        events.extend(new_events)
        started_at = current.get("started_at")
        if started_at is None and stage in ("safety", "panel", "recording", "completed"):
            started_at = now
        completed_at = current.get("completed_at")
        if stage == "completed" and completed_at is None:
            completed_at = now
        if stage != "completed":
            completed_at = None
        updated = {
            "key": key,
            "session_id": session_id,
            "scenario_id": scenario_id,
            "stage": stage,
            "started_at": started_at,
            "completed_at": completed_at,
            "updated_at": now,
            "delay_minutes": delay_minutes,
            "delay_reason": delay_reason,
            "findings_note": findings_note,
            "action_taken": action_taken,
            "field_follow_up": field_follow_up,
            "report_registered_at": report_at,
            "events": events[-MAX_EVENTS:],
        }
        conn.execute(
            """
            INSERT INTO field_executions (
              session_id, scenario_id, stage, started_at, completed_at, updated_at, delay_minutes,
              delay_reason, findings_note, action_taken, field_follow_up, report_registered_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (session_id, scenario_id) DO UPDATE SET
              stage = excluded.stage,
              started_at = excluded.started_at,
              completed_at = excluded.completed_at,
              updated_at = excluded.updated_at,
              delay_minutes = excluded.delay_minutes,
              delay_reason = excluded.delay_reason,
              findings_note = excluded.findings_note,
              action_taken = excluded.action_taken,
              field_follow_up = excluded.field_follow_up,
              report_registered_at = excluded.report_registered_at
            """,
            (
                session_id,
                scenario_id,
                stage,
                started_at,
                completed_at,
                now,
                delay_minutes,
                delay_reason,
                findings_note,
                action_taken,
                1 if field_follow_up else 0,
                report_at,
            ),
        )
        _append_events(conn, session_id, scenario_id, new_events)
    return updated
