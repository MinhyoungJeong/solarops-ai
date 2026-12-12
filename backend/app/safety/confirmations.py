"""Field confirmations. Stored apart from model outputs and scenario inputs.

A confirmation never overwrites the AI prediction or CP set, and it is not an
input to safety grade, inspection priority, rank, or queue assignment.

Stored in the SQLite table ``field_confirmations``: only the user class and its
timestamps. AI fields and the updated action are computed on read.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from app import db
from app.safety.priority import literature_action
from app.safety.scenarios import get_scenario


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _record(scenario_id: str) -> Optional[dict]:
    with db.connect() as conn:
        row = conn.execute(
            "SELECT scenario_id, user_class, confirmed_at, updated_at FROM field_confirmations WHERE scenario_id = ?",
            (scenario_id,),
        ).fetchone()
    return None if row is None else dict(row)


def confirmation_view(scenario_id: str) -> Optional[dict]:
    """Live AI fields plus the stored user class. Missing record is None."""

    record = _record(scenario_id)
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
    now = _now()
    with db.transaction() as conn:
        # confirmed_at keeps the first save; updated_at moves on every save.
        conn.execute(
            """
            INSERT INTO field_confirmations (scenario_id, user_class, confirmed_at, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT (scenario_id) DO UPDATE SET
              user_class = excluded.user_class,
              updated_at = excluded.updated_at
            """,
            (scenario_id, cleaned, now, now),
        )
    view = confirmation_view(scenario_id)
    if view is None:
        raise RuntimeError("confirmation was not stored")
    return view


def reset_confirmation(scenario_id: str) -> None:
    get_scenario(scenario_id)
    with db.transaction() as conn:
        conn.execute("DELETE FROM field_confirmations WHERE scenario_id = ?", (scenario_id,))
