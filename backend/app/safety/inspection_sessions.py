"""Inspection session notes. Separate from work status and field confirmation.

Creating, updating, or submitting a session does not read or write work status,
field confirmations, safety grades, or model outputs.
"""

from __future__ import annotations

import json
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Optional

from app.safety.scenarios import get_scenario

STORE_PATH = Path(__file__).resolve().parents[2] / "data" / "inspection_sessions.json"
_LOCK = threading.Lock()

URGENT_RESPONSES = ("needed", "handed_off", "recorded")
# all/urgent/panels are the planner tabs. inspection/review remain valid for sessions saved earlier.
# selected_ids is the chosen set. execution_order is the work sequence.
# Neither field clears a safety alarm or authorizes field release.
FOCUSES = ("all", "urgent", "panels", "inspection", "review")
PLANNING_MODES = ("manual", "ai")
TASK_TYPES = ("", "safety_response", "panel_inspection", "diagnostic_review")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _read() -> Dict[str, dict]:
    if not STORE_PATH.exists():
        return {}
    payload = json.loads(STORE_PATH.read_text(encoding="utf-8"))
    records = payload.get("records", {})
    if not isinstance(records, dict):
        return {}
    return records


def _write(records: Dict[str, dict]) -> None:
    STORE_PATH.parent.mkdir(parents=True, exist_ok=True)
    STORE_PATH.write_text(
        json.dumps({"records": records}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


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


def create_session(site_id: str, scenario_ids: list, weather: object = None) -> dict:
    site = str(site_id).strip()
    if not site:
        raise ValueError("site_id is required")
    ids = [str(item) for item in scenario_ids]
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
    with _LOCK:
        records = _read()
        records[record["session_id"]] = record
        _write(records)
    return present_session(record)


def get_session(session_id: str) -> dict:
    with _LOCK:
        record = _read().get(session_id)
    if record is None:
        raise KeyError(session_id)
    return present_session(record)


def list_sessions(site_id: Optional[str] = None, status: Optional[str] = None) -> list:
    with _LOCK:
        records = list(_read().values())
    if site_id:
        records = [item for item in records if item.get("site_id") == site_id]
    if status == "planned":
        records = [item for item in records if item.get("status") in ("planned", "submitted")]
    elif status:
        records = [item for item in records if item.get("status") == status]
    records = [present_session(item) for item in records]
    return sorted(records, key=lambda item: item.get("updated_at") or "", reverse=True)


def save_session(session_id: str, patch: dict) -> dict:
    with _LOCK:
        records = _read()
        current = records.get(session_id)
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
        records[session_id] = updated
        _write(records)
    return present_session(updated)


def submit_session(session_id: str) -> dict:
    with _LOCK:
        records = _read()
        current = records.get(session_id)
        if current is None:
            raise KeyError(session_id)
        if current.get("status") in ("planned", "submitted"):
            return present_session(current)
        if not list(current.get("selected_ids") or []):
            raise ValueError("Select at least one asset before submitting the plan")
        now = _now()
        updated = {**current, "status": "planned", "submitted_at": now, "updated_at": now, "step": 4}
        records[session_id] = updated
        _write(records)
    return present_session(updated)
