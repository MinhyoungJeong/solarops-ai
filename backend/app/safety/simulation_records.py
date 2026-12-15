"""Reports written by a submitted-plan simulation, and the demo reset.

Plans stay in inspection_sessions. Reset removes work status, field
confirmations, field executions, and follow-up tasks for the demo sites.
"""

from __future__ import annotations

from typing import Optional

from app import db
from app.safety.scenarios import DEMO_SITE_SCENARIOS


def _scenario_ids() -> list:
    seen = []
    for group in DEMO_SITE_SCENARIOS.values():
        for scenario_id in group:
            if scenario_id not in seen:
                seen.append(scenario_id)
    return seen


def _placeholders(values: list) -> str:
    return ",".join("?" for _ in values)


def list_reports(site_id: Optional[str] = None) -> list:
    """Stored inspection reports, newest first. Asset names are not stored here."""

    clauses = ["e.report_registered_at IS NOT NULL"]
    params: list = []
    if site_id:
        clauses.append("s.site_id = ?")
        params.append(site_id)
    where = " AND ".join(clauses)
    with db.connect() as conn:
        rows = conn.execute(
            f"""
            SELECT e.session_id, e.scenario_id, s.site_id, s.plan_assignee,
                   e.stage, e.started_at, e.completed_at, e.report_registered_at,
                   e.delay_minutes, e.delay_reason, e.findings_note, e.action_taken,
                   e.field_follow_up
            FROM field_executions e
            JOIN inspection_sessions s ON s.session_id = e.session_id
            WHERE {where}
            ORDER BY e.report_registered_at DESC, e.rowid DESC
            """,
            params,
        ).fetchall()
    reports = []
    for row in rows:
        session_id = row["session_id"]
        scenario_id = row["scenario_id"]
        reports.append(
            {
                "report_id": f"rpt_{session_id}_{scenario_id}",
                "session_id": session_id,
                "scenario_id": scenario_id,
                "site_id": row["site_id"],
                "plan_assignee": row["plan_assignee"],
                "stage": row["stage"],
                "started_at": row["started_at"],
                "completed_at": row["completed_at"],
                "report_registered_at": row["report_registered_at"],
                "delay_minutes": row["delay_minutes"],
                "delay_reason": row["delay_reason"],
                "findings_note": row["findings_note"],
                "action_taken": row["action_taken"],
                "field_follow_up": bool(row["field_follow_up"]),
            }
        )
    return reports


def reset_demo_outcomes() -> dict:
    """Clear simulation outcomes for demo sites. Submitted plans remain."""

    scenario_ids = _scenario_ids()
    site_ids = list(DEMO_SITE_SCENARIOS)
    with db.transaction() as conn:
        session_ids = [
            row["session_id"]
            for row in conn.execute(
                f"SELECT session_id FROM inspection_sessions WHERE site_id IN ({_placeholders(site_ids)})",
                site_ids,
            )
        ]
        follow_ups = 0
        executions = 0
        if session_ids:
            marks = _placeholders(session_ids)
            follow_ups = conn.execute(
                f"DELETE FROM follow_up_tasks WHERE session_id IN ({marks})",
                session_ids,
            ).rowcount
            executions = conn.execute(
                f"DELETE FROM field_executions WHERE session_id IN ({marks})",
                session_ids,
            ).rowcount
        statuses = conn.execute(
            f"DELETE FROM work_status WHERE scenario_id IN ({_placeholders(scenario_ids)})",
            scenario_ids,
        ).rowcount
        confirmations = conn.execute(
            f"DELETE FROM field_confirmations WHERE scenario_id IN ({_placeholders(scenario_ids)})",
            scenario_ids,
        ).rowcount
    return {
        "work_status": statuses,
        "field_confirmations": confirmations,
        "field_executions": executions,
        "follow_up_tasks": follow_ups,
    }
