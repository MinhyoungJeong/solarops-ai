"""Field confirmations. Stored apart from model outputs and scenario inputs.

A confirmation never overwrites the AI prediction or CP set, and it is not an
input to safety grade, inspection priority, rank, or queue assignment.
"""

from __future__ import annotations

import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Optional

from app.safety.priority import literature_action
from app.safety.scenarios import get_scenario

STORE_PATH = Path(__file__).resolve().parents[2] / "data" / "field_confirmations.json"
_LOCK = threading.Lock()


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


def confirmation_view(scenario_id: str) -> Optional[dict]:
    """Live AI fields plus the stored user class. Missing record is None."""

    with _LOCK:
        record = _read().get(scenario_id)
    if record is None:
        return None
    snapshot = get_scenario(scenario_id)
    thermal = snapshot.thermal
    predicted = None if thermal is None else thermal.predicted_class
    candidates = [] if thermal is None else list(thermal.candidate_set)
    user_class = record["user_class"]
    mismatch = user_class not in candidates
    action = literature_action(user_class) or "검토 필요"
    if mismatch:
        updated = (
            f"현장 확인 클래스 {user_class}는 CP 후보 집합 밖이다. {action}. "
            "AI 예측과 CP 집합은 변경하지 않음."
        )
    else:
        updated = f"현장 확인: {action}. AI 예측과 CP 집합은 변경하지 않음."
    return {
        "scenario_id": scenario_id,
        "status": "field_verified",
        "user_class": user_class,
        "confirmed_at": record["confirmed_at"],
        "updated_at": record["updated_at"],
        "mismatch": mismatch,
        "updated_action": updated,
        "ai_predicted_class": predicted,
        "ai_top1_prob": None if thermal is None else thermal.top1_prob,
        "ai_candidate_set": candidates,
        "ai_cp_status": None if thermal is None else thermal.uncertainty_status,
    }


def save_confirmation(scenario_id: str, user_class: str) -> dict:
    cleaned = user_class.strip()
    if not cleaned:
        raise ValueError("user_class is required")
    get_scenario(scenario_id)
    with _LOCK:
        records = _read()
        previous = records.get(scenario_id)
        now = _now()
        records[scenario_id] = {
            "scenario_id": scenario_id,
            "user_class": cleaned,
            "confirmed_at": previous["confirmed_at"] if previous else now,
            "updated_at": now,
        }
        _write(records)
    view = confirmation_view(scenario_id)
    if view is None:
        raise RuntimeError("confirmation was not stored")
    return view


def reset_confirmation(scenario_id: str) -> None:
    get_scenario(scenario_id)
    with _LOCK:
        records = _read()
        records.pop(scenario_id, None)
        _write(records)
