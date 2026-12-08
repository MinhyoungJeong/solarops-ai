"""Inspection work status. Separate from field confirmation and safety ranking.

A status is the field team's progress on a scenario. It is not an input to
safety grade, inspection priority, rank, queue, or Field Verified.
"""

from __future__ import annotations

import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict

from app.safety.scenarios import get_scenario

STORE_PATH = Path(__file__).resolve().parents[2] / "data" / "work_status.json"
_LOCK = threading.Lock()

WORK_STATUSES = ("todo", "in_progress", "done", "cancelled")
DEFAULT_STATUS = "todo"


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
        json.dumps({"records": records}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def work_status_for(scenario_id: str) -> str:
    with _LOCK:
        record = _read().get(scenario_id)
    if record is None:
        return DEFAULT_STATUS
    status = record.get("work_status")
    if status not in WORK_STATUSES:
        return DEFAULT_STATUS
    return status


def save_work_status(scenario_id: str, status: str) -> dict:
    if status not in WORK_STATUSES:
        raise ValueError("work_status must be todo, in_progress, done, or cancelled")
    get_scenario(scenario_id)
    now = _now()
    with _LOCK:
        records = _read()
        records[scenario_id] = {
            "scenario_id": scenario_id,
            "work_status": status,
            "updated_at": now,
        }
        _write(records)
    return {"scenario_id": scenario_id, "work_status": status, "updated_at": now}
