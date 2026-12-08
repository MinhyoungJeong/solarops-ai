"""Follow-up tasks created from a field result. Separate from work status."""

from __future__ import annotations

import json
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Optional

from app.safety.field_execution import list_execution
from app.safety.inspection_sessions import get_session

STORE_PATH = Path(__file__).resolve().parents[2] / "data" / "follow_up_tasks.json"
_LOCK = threading.Lock()

STATUSES = ("todo", "in_progress", "done", "cancelled")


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


def _title_key(title: str) -> str:
    return " ".join(title.strip().lower().split())


def list_follow_ups(session_id: Optional[str] = None) -> list:
    with _LOCK:
        records = list(_read().values())
    if session_id:
        records = [item for item in records if item.get("session_id") == session_id]
    return sorted(records, key=lambda item: item.get("updated_at") or "", reverse=True)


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
    with _LOCK:
        records = _read()
        for item in records.values():
            if item.get("session_id") == session_id and item.get("scenario_id") == scenario_id and item.get("title_key") == key:
                return item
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
        records[record["task_id"]] = record
        _write(records)
    return record


def update_follow_up(task_id: str, patch: dict) -> dict:
    with _LOCK:
        records = _read()
        current = records.get(task_id)
        if current is None:
            raise KeyError(task_id)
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
        records[task_id] = updated
        _write(records)
    return updated
