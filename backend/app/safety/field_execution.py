"""Field execution for one inspection plan.

Records are keyed by session_id and scenario_id. They do not read or write
work status, field confirmations, safety grades, or model outputs.
A completed stage is not a repair and does not clear an alarm.
"""

from __future__ import annotations

import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Optional

from app.safety.inspection_sessions import get_session
from app.safety.scenarios import get_scenario

STORE_PATH = Path(__file__).resolve().parents[2] / "data" / "field_execution.json"
_LOCK = threading.Lock()

STAGES = ("accepted", "safety", "panel", "recording", "completed")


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


def list_execution(session_id: str) -> list:
    prefix = f"{session_id}:"
    with _LOCK:
        records = list(_read().values())
    matched = [item for item in records if str(item.get("session_id")) == session_id or str(item.get("key", "")).startswith(prefix)]
    return sorted(matched, key=lambda item: item.get("updated_at") or "")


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
    with _LOCK:
        records = _read()
        current = records.get(key) or {
            "key": key,
            "session_id": session_id,
            "scenario_id": scenario_id,
            "stage": "",
            "started_at": None,
            "completed_at": None,
            "report_registered_at": None,
            "events": [],
        }
        events = list(current.get("events") or [])
        previous = current.get("stage") or ""
        if stage != previous:
            events.append({"at": now, "kind": stage, "message": _message(stage, scenario_id, delay_minutes)})
        previous_delay = current.get("delay_minutes")
        if delay_minutes is not None and (delay_minutes != previous_delay or delay_reason != (current.get("delay_reason") or "")):
            events.append({"at": now, "kind": "delay", "message": _message("delay", scenario_id, delay_minutes)})
        report_at = current.get("report_registered_at")
        if register_report and not report_at:
            report_at = now
            events.append({"at": now, "kind": "report", "message": _message("report", scenario_id, delay_minutes)})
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
            "events": events[-40:],
        }
        records[key] = updated
        _write(records)
    return updated
