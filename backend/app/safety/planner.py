"""Deterministic inspection plans from the stored safety worklist.

This module does not call a language model. It reads stored diagnoses,
safety grades, conformal prediction status, and the existing sort keys.
"""

from __future__ import annotations

from app.safety.inspection_sessions import create_session, get_session, save_session
from app.safety.queues import WorkItem, ordered_for_execution
from app.safety.scenarios import compose_worklist, get_scenario

STAGE_IDS = ("assets", "safety", "cp", "priority", "instructions", "plan")


def _task_type(item: WorkItem) -> str:
    if item.queue == "urgent":
        return "safety_response"
    if item.queue == "review":
        return "diagnostic_review"
    return "panel_inspection"


def _instruction_for(item: WorkItem) -> dict:
    return {
        "request_note": item.recommended_action,
        "extra_check": item.queue == "review",
        "manager_note": "",
        "assignee": "",
        "task_type": _task_type(item),
        "selection_reason": item.queue_reason,
    }


def generate_inspection_plan(site_id: str, scenario_ids: list) -> dict:
    ids = [str(item) for item in scenario_ids]
    if not ids:
        raise ValueError("scenario_ids is required")
    for scenario_id in ids:
        get_scenario(scenario_id)
    stages = [{"id": "assets", "status": "completed"}]
    worklist = compose_worklist(ids)
    stages.append({"id": "safety", "status": "completed"})
    stages.append({"id": "cp", "status": "completed"})
    chosen = [item for group in (worklist.urgent, worklist.inspection, worklist.review) for item in group]
    ordered = list(ordered_for_execution(chosen))
    stages.append({"id": "priority", "status": "completed"})
    instructions = {item.scenario_id: _instruction_for(item) for item in ordered}
    tasks = [
        {
            "scenario_id": item.scenario_id,
            "execution_index": index,
            "task_type": _task_type(item),
            "phase": 1 if item.queue == "urgent" else 2,
            "queue": item.queue,
        }
        for index, item in enumerate(ordered, start=1)
    ]
    stages.append({"id": "instructions", "status": "completed"})
    created = create_session(site_id, ids)
    order = [item.scenario_id for item in ordered]
    saved = save_session(
        created["session_id"],
        {
            "planning_mode": "ai",
            "step": 4,
            "focus": "all",
            "selected_ids": order,
            "execution_order": order,
            "instructions": instructions,
            "plan_assignee": "",
        },
    )
    stages.append({"id": "plan", "status": "completed"})
    return {"stages": stages, "session": saved, "tasks": tasks}


def draft_follow_up_plan(source_session_id: str, scenario_ids: list) -> dict:
    source = get_session(source_session_id)
    if source.get("status") not in ("planned", "submitted"):
        raise ValueError("A follow-up draft requires a submitted plan")
    allowed = list(source.get("selected_ids") or [])
    chosen_ids = []
    for raw in scenario_ids:
        scenario_id = str(raw)
        if scenario_id not in allowed:
            raise ValueError("Follow-up asset is not in the source plan")
        if scenario_id not in chosen_ids:
            chosen_ids.append(scenario_id)
    if not chosen_ids:
        raise ValueError("No follow-up targets")
    worklist = compose_worklist(list(source.get("scenario_ids") or []))
    by_id = {
        item.scenario_id: item
        for group in (worklist.urgent, worklist.inspection, worklist.review, worklist.excluded)
        for item in group
    }
    ordered_items = [by_id[scenario_id] for scenario_id in chosen_ids if scenario_id in by_id]
    ordered = [item.scenario_id for item in ordered_for_execution(ordered_items)]
    for scenario_id in chosen_ids:
        if scenario_id not in ordered:
            ordered.append(scenario_id)
    created = create_session(source["site_id"], list(source.get("scenario_ids") or []), source.get("weather"))
    source_instructions = source.get("instructions") or {}
    instructions = {}
    for scenario_id in ordered:
        current = source_instructions.get(scenario_id) or {}
        item = by_id.get(scenario_id)
        instructions[scenario_id] = {
            "request_note": current.get("request_note") or (item.recommended_action if item else ""),
            "extra_check": bool(current.get("extra_check")) or bool(item and item.queue == "review"),
            "manager_note": "",
            "assignee": "",
            "task_type": current.get("task_type") or (_task_type(item) if item else ""),
            "selection_reason": current.get("selection_reason") or (item.queue_reason if item else ""),
        }
    return save_session(
        created["session_id"],
        {
            "planning_mode": "manual",
            "step": 4,
            "focus": "all",
            "selected_ids": ordered,
            "execution_order": ordered,
            "plan_assignee": source.get("plan_assignee") or "",
            "instructions": instructions,
        },
    )
