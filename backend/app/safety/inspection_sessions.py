"""Inspection session notes. Separate from work status and field confirmation.

Creating, updating, or submitting a session does not read or write work status,
field confirmations, safety grades, or model outputs.

Stored in SQLite: ``inspection_sessions`` holds the header, and
``session_scenarios``, ``session_selected_assets``, ``session_instructions``,
``session_urgent_responses`` and ``session_drafts`` hold the per-asset rows.
The API record is rebuilt from those tables in the same shape as before.
"""

from __future__ import annotations

import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Dict, Optional

from app import db
from app.safety.scenarios import get_scenario

URGENT_RESPONSES = ("needed", "handed_off", "recorded")
# all/urgent/panels are the planner tabs. inspection/review remain valid for sessions saved earlier.
# selected_ids is the chosen set. execution_order is the work sequence.
# Neither field clears a safety alarm or authorizes field release.
FOCUSES = ("all", "urgent", "panels", "inspection", "review")
PLANNING_MODES = ("manual", "ai")
TASK_TYPES = ("", "safety_response", "panel_inspection", "diagnostic_review")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


# --- storage ---------------------------------------------------------------


def _load(conn: sqlite3.Connection, session_id: str) -> Optional[dict]:
    """Rebuild the stored session record. Key order matches the former JSON record."""

    row = conn.execute("SELECT * FROM inspection_sessions WHERE session_id = ?", (session_id,)).fetchone()
    if row is None:
        return None
    scenario_ids = [
        item["scenario_id"]
        for item in conn.execute(
            "SELECT scenario_id FROM session_scenarios WHERE session_id = ? ORDER BY position, rowid",
            (session_id,),
        )
    ]
    selected_rows = conn.execute(
        "SELECT scenario_id, selected_position, execution_position FROM session_selected_assets WHERE session_id = ?",
        (session_id,),
    ).fetchall()
    selected_ids = [item["scenario_id"] for item in sorted(selected_rows, key=lambda item: item["selected_position"])]
    execution_order = [item["scenario_id"] for item in sorted(selected_rows, key=lambda item: item["execution_position"])]
    urgent = {
        item["scenario_id"]: item["response"]
        for item in conn.execute(
            "SELECT scenario_id, response FROM session_urgent_responses WHERE session_id = ? ORDER BY rowid",
            (session_id,),
        )
    }
    drafts = {
        item["scenario_id"]: {
            "user_class": item["user_class"],
            "needs_follow_up": bool(item["needs_follow_up"]),
            "note": item["note"],
            "follow_up_needed": bool(item["follow_up_needed"]),
            "class_saved": bool(item["class_saved"]),
            "status_saved": bool(item["status_saved"]),
        }
        for item in conn.execute("SELECT * FROM session_drafts WHERE session_id = ? ORDER BY rowid", (session_id,))
    }
    instructions = {
        item["scenario_id"]: {
            "request_note": item["request_note"],
            "extra_check": bool(item["extra_check"]),
            "manager_note": item["manager_note"],
            "assignee": item["assignee"],
            "task_type": item["task_type"],
            "selection_reason": item["selection_reason"],
        }
        for item in conn.execute("SELECT * FROM session_instructions WHERE session_id = ? ORDER BY rowid", (session_id,))
    }
    weather = None
    if row["weather_condition"] is not None:
        weather = {
            "condition": row["weather_condition"],
            "period": row["weather_period"] or "",
            "temperature_c": row["weather_temperature_c"],
            "humidity": row["weather_humidity"],
            "wind_ms": row["weather_wind_ms"],
            "rainfall_mm": row["weather_rainfall_mm"],
        }
    return {
        "session_id": row["session_id"],
        "site_id": row["site_id"],
        "scenario_ids": scenario_ids,
        "started_at": row["started_at"],
        "updated_at": row["updated_at"],
        "submitted_at": row["submitted_at"],
        "status": row["status"],
        "step": row["step"],
        "asset_index": row["asset_index"],
        "review_index": row["review_index"],
        "focus": row["focus"],
        "return_to_review": bool(row["return_to_review"]),
        "urgent_responses": urgent,
        "drafts": drafts,
        "weather": weather,
        "planning_mode": row["planning_mode"],
        "selected_ids": selected_ids,
        "execution_order": execution_order,
        "plan_assignee": row["plan_assignee"],
        "instructions": instructions,
    }


def _store_header(conn: sqlite3.Connection, record: dict) -> None:
    weather = record.get("weather") or None
    conn.execute(
        """
        INSERT INTO inspection_sessions (
          session_id, site_id, started_at, updated_at, submitted_at, status, step,
          asset_index, review_index, focus, return_to_review, planning_mode, plan_assignee,
          weather_condition, weather_period, weather_temperature_c, weather_humidity,
          weather_wind_ms, weather_rainfall_mm
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (session_id) DO UPDATE SET
          site_id = excluded.site_id,
          started_at = excluded.started_at,
          updated_at = excluded.updated_at,
          submitted_at = excluded.submitted_at,
          status = excluded.status,
          step = excluded.step,
          asset_index = excluded.asset_index,
          review_index = excluded.review_index,
          focus = excluded.focus,
          return_to_review = excluded.return_to_review,
          planning_mode = excluded.planning_mode,
          plan_assignee = excluded.plan_assignee,
          weather_condition = excluded.weather_condition,
          weather_period = excluded.weather_period,
          weather_temperature_c = excluded.weather_temperature_c,
          weather_humidity = excluded.weather_humidity,
          weather_wind_ms = excluded.weather_wind_ms,
          weather_rainfall_mm = excluded.weather_rainfall_mm
        """,
        (
            record["session_id"],
            record["site_id"],
            record["started_at"],
            record["updated_at"],
            record.get("submitted_at"),
            record["status"],
            int(record["step"]),
            int(record["asset_index"]),
            int(record["review_index"]),
            record["focus"],
            1 if record.get("return_to_review") else 0,
            record.get("planning_mode") or "manual",
            record.get("plan_assignee") or "",
            None if weather is None else weather.get("condition"),
            None if weather is None else weather.get("period"),
            None if weather is None else weather.get("temperature_c"),
            None if weather is None else weather.get("humidity"),
            None if weather is None else weather.get("wind_ms"),
            None if weather is None else weather.get("rainfall_mm"),
        ),
    )


def _store_scenarios(conn: sqlite3.Connection, session_id: str, scenario_ids: list) -> None:
    conn.execute("DELETE FROM session_scenarios WHERE session_id = ?", (session_id,))
    conn.executemany(
        "INSERT INTO session_scenarios (session_id, scenario_id, position) VALUES (?, ?, ?)",
        [(session_id, scenario_id, index) for index, scenario_id in enumerate(scenario_ids)],
    )


def _store_plan_rows(conn: sqlite3.Connection, record: dict) -> None:
    """Replace selected assets, instructions, urgent responses, and drafts."""

    session_id = record["session_id"]
    for table in ("session_selected_assets", "session_instructions", "session_urgent_responses", "session_drafts"):
        conn.execute(f"DELETE FROM {table} WHERE session_id = ?", (session_id,))
    selected = list(record.get("selected_ids") or [])
    order = list(record.get("execution_order") or [])
    execution_position = {scenario_id: index for index, scenario_id in enumerate(order)}
    # execution_order is a permutation of selected_ids (see _execution_order); any gap goes last.
    conn.executemany(
        """
        INSERT INTO session_selected_assets (session_id, scenario_id, selected_position, execution_position)
        VALUES (?, ?, ?, ?)
        """,
        [
            (session_id, scenario_id, index, execution_position.get(scenario_id, len(order) + index))
            for index, scenario_id in enumerate(selected)
        ],
    )
    conn.executemany(
        """
        INSERT INTO session_instructions (
          session_id, scenario_id, request_note, extra_check, manager_note, assignee, task_type, selection_reason
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                session_id,
                scenario_id,
                item["request_note"],
                1 if item["extra_check"] else 0,
                item["manager_note"],
                item["assignee"],
                item["task_type"],
                item["selection_reason"],
            )
            for scenario_id, item in (record.get("instructions") or {}).items()
        ],
    )
    conn.executemany(
        "INSERT INTO session_urgent_responses (session_id, scenario_id, response) VALUES (?, ?, ?)",
        [(session_id, scenario_id, value) for scenario_id, value in (record.get("urgent_responses") or {}).items()],
    )
    conn.executemany(
        """
        INSERT INTO session_drafts (
          session_id, scenario_id, user_class, needs_follow_up, note, follow_up_needed, class_saved, status_saved
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                session_id,
                scenario_id,
                item["user_class"],
                1 if item["needs_follow_up"] else 0,
                item["note"],
                1 if item["follow_up_needed"] else 0,
                1 if item["class_saved"] else 0,
                1 if item["status_saved"] else 0,
            )
            for scenario_id, item in (record.get("drafts") or {}).items()
        ],
    )


# --- validation (unchanged) ------------------------------------------------


def _draft(raw: object) -> dict:
    source = raw if isinstance(raw, dict) else {}
    return {
        "user_class": str(source.get("user_class") or "")[:80],
        "needs_follow_up": bool(source.get("needs_follow_up")),
        "note": str(source.get("note") or "")[:2000],
        "follow_up_needed": bool(source.get("follow_up_needed")),
        "class_saved": bool(source.get("class_saved")),
        "status_saved": bool(source.get("status_saved")),
    }


def _weather(raw: object) -> Optional[dict]:
    if not isinstance(raw, dict):
        return None
    def number(key: str):
        value = raw.get(key)
        if value is None or value == "":
            return None
        return float(value)

    return {
        "condition": str(raw.get("condition") or "UNKNOWN")[:40],
        "period": str(raw.get("period") or "")[:20],
        "temperature_c": number("temperature_c"),
        "humidity": number("humidity"),
        "wind_ms": number("wind_ms"),
        "rainfall_mm": number("rainfall_mm"),
    }


def _urgent(raw: object) -> Dict[str, str]:
    if not isinstance(raw, dict):
        return {}
    cleaned = {}
    for key, value in raw.items():
        if value not in URGENT_RESPONSES:
            raise ValueError("urgent response is invalid")
        get_scenario(str(key))
        cleaned[str(key)] = value
    return cleaned


def _drafts(raw: object) -> Dict[str, dict]:
    if not isinstance(raw, dict):
        return {}
    cleaned = {}
    for key, value in raw.items():
        get_scenario(str(key))
        cleaned[str(key)] = _draft(value)
    return cleaned


def _instruction(raw: object) -> dict:
    source = raw if isinstance(raw, dict) else {}
    task_type = str(source.get("task_type") or "")
    if task_type not in TASK_TYPES:
        raise ValueError("task_type is not recognized")
    return {
        "request_note": str(source.get("request_note") or "")[:2000],
        "extra_check": bool(source.get("extra_check")),
        "manager_note": str(source.get("manager_note") or "")[:2000],
        "assignee": str(source.get("assignee") or "")[:80],
        "task_type": task_type,
        "selection_reason": str(source.get("selection_reason") or "")[:500],
    }


def _instructions(raw: object, allowed: list) -> Dict[str, dict]:
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        raise ValueError("instructions must be an object")
    cleaned = {}
    for key, value in raw.items():
        scenario_id = str(key)
        if scenario_id not in allowed:
            raise ValueError("instruction asset is not in this session")
        get_scenario(scenario_id)
        cleaned[scenario_id] = _instruction(value)
    return cleaned


def _selected(raw: object, allowed: list) -> list:
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise ValueError("selected_ids must be a list")
    cleaned = []
    for item in raw:
        scenario_id = str(item)
        if scenario_id not in allowed:
            raise ValueError("selected asset is not in this session")
        get_scenario(scenario_id)
        if scenario_id not in cleaned:
            cleaned.append(scenario_id)
    return cleaned


def _execution_order(raw: object, selected: list) -> list:
    """Keep a stored sequence, then append any selected id that is missing.

    An id outside the selected set is rejected. CP status is not a sort key here.
    """

    if raw is None:
        raw = []
    if not isinstance(raw, list):
        raise ValueError("execution_order must be a list")
    selected_set = set(selected)
    cleaned = []
    for item in raw:
        scenario_id = str(item)
        if scenario_id not in selected_set:
            raise ValueError("execution asset is not selected")
        get_scenario(scenario_id)
        if scenario_id not in cleaned:
            cleaned.append(scenario_id)
    for scenario_id in selected:
        if scenario_id not in cleaned:
            cleaned.append(scenario_id)
    return cleaned


def present_session(record: dict) -> dict:
    """Fill plan fields for sessions saved before planning existed. Does not write."""

    status = record.get("status") or "active"
    return {
        **record,
        "status": status,
        "planning_mode": record.get("planning_mode") if record.get("planning_mode") in PLANNING_MODES else "manual",
        "selected_ids": list(record.get("selected_ids") or []),
        "execution_order": list(record.get("execution_order") or []),
        "plan_assignee": str(record.get("plan_assignee") or ""),
        "instructions": {
            str(key): _instruction(value)
            for key, value in (record.get("instructions") if isinstance(record.get("instructions"), dict) else {}).items()
        },
    }


# --- API operations ----------------------------------------------------------


def create_session(site_id: str, scenario_ids: list, weather: object = None) -> dict:
    site = str(site_id).strip()
    if not site:
        raise ValueError("site_id is required")
    # session_scenarios has (session_id, scenario_id) as its key: keep the first occurrence.
    ids = list(dict.fromkeys(str(item) for item in scenario_ids))
    for scenario_id in ids:
        get_scenario(scenario_id)
    now = _now()
    record = {
        "session_id": uuid.uuid4().hex,
        "site_id": site,
        "scenario_ids": ids,
        "started_at": now,
        "updated_at": now,
        "submitted_at": None,
        "status": "active",
        "step": 1,
        "asset_index": 0,
        "review_index": 0,
        "focus": "all",
        "return_to_review": False,
        "urgent_responses": {},
        "drafts": {},
        "weather": _weather(weather),
        "planning_mode": "manual",
        "selected_ids": [],
        "execution_order": [],
        "plan_assignee": "",
        "instructions": {},
    }
    with db.transaction() as conn:
        _store_header(conn, record)
        _store_scenarios(conn, record["session_id"], ids)
    return present_session(record)


def get_session(session_id: str) -> dict:
    with db.connect() as conn:
        record = _load(conn, session_id)
    if record is None:
        raise KeyError(session_id)
    return present_session(record)


def list_sessions(site_id: Optional[str] = None, status: Optional[str] = None) -> list:
    clauses = []
    params: list = []
    if site_id:
        clauses.append("site_id = ?")
        params.append(site_id)
    if status == "planned":
        clauses.append("status IN ('planned', 'submitted')")
    elif status:
        clauses.append("status = ?")
        params.append(status)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with db.connect() as conn:
        ids = [
            row["session_id"]
            for row in conn.execute(
                f"SELECT session_id FROM inspection_sessions {where} ORDER BY updated_at DESC, rowid",
                params,
            )
        ]
        records = [_load(conn, session_id) for session_id in ids]
    return [present_session(item) for item in records if item is not None]


def save_session(session_id: str, patch: dict) -> dict:
    with db.transaction() as conn:
        current = _load(conn, session_id)
        if current is None:
            raise KeyError(session_id)
        if current.get("status") != "active":
            raise ValueError("submitted plan cannot be edited")
        step = int(patch.get("step", current["step"]))
        if step not in (1, 2, 3, 4):
            raise ValueError("step must be 1 to 4")
        focus = str(patch.get("focus", current["focus"]))
        if focus not in FOCUSES:
            raise ValueError("focus is invalid")
        asset_index = int(patch.get("asset_index", current["asset_index"]))
        review_index = int(patch.get("review_index", current["review_index"]))
        if asset_index < 0 or review_index < 0:
            raise ValueError("asset index must be zero or greater")
        allowed = list(current.get("scenario_ids") or [])
        selected_ids = (
            _selected(patch["selected_ids"], allowed) if "selected_ids" in patch else list(current.get("selected_ids") or [])
        )
        stored_order = patch["execution_order"] if "execution_order" in patch else current.get("execution_order")
        execution_order = _execution_order(stored_order, selected_ids)
        instructions = (
            _instructions(patch["instructions"], allowed) if "instructions" in patch else dict(current.get("instructions") or {})
        )
        assignee = str(patch.get("plan_assignee", current.get("plan_assignee") or ""))[:80]
        mode = str(patch.get("planning_mode", current.get("planning_mode") or "manual"))
        if mode not in PLANNING_MODES:
            raise ValueError("planning_mode must be manual or ai")
        updated = {
            **current,
            "step": step,
            "asset_index": asset_index,
            "review_index": review_index,
            "focus": focus,
            "return_to_review": bool(patch.get("return_to_review", current["return_to_review"])),
            "urgent_responses": _urgent(patch.get("urgent_responses", current["urgent_responses"])),
            "drafts": _drafts(patch.get("drafts", current["drafts"])),
            "weather": _weather(patch["weather"]) if "weather" in patch else current.get("weather"),
            "selected_ids": selected_ids,
            "execution_order": execution_order,
            "planning_mode": mode,
            "plan_assignee": assignee,
            "instructions": instructions,
            "updated_at": _now(),
        }
        _store_header(conn, updated)
        _store_plan_rows(conn, updated)
    return present_session(updated)


def submit_session(session_id: str) -> dict:
    with db.transaction() as conn:
        current = _load(conn, session_id)
        if current is None:
            raise KeyError(session_id)
        if current.get("status") in ("planned", "submitted"):
            return present_session(current)
        if not list(current.get("selected_ids") or []):
            raise ValueError("Select at least one asset before submitting the plan")
        now = _now()
        updated = {**current, "status": "planned", "submitted_at": now, "updated_at": now, "step": 4}
        conn.execute(
            "UPDATE inspection_sessions SET status = 'planned', submitted_at = ?, updated_at = ?, step = 4 WHERE session_id = ?",
            (now, now, session_id),
        )
    return present_session(updated)
