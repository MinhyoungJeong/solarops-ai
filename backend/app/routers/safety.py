from typing import List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.safety.confirmations import confirmation_view, reset_confirmation, save_confirmation
from app.safety.field_execution import list_execution, save_execution
from app.safety.follow_ups import create_follow_up, list_follow_ups, update_follow_up
from app.safety.inspection_sessions import (
    create_session,
    get_session,
    list_sessions,
    save_session,
    submit_session,
)
from app.safety.planner import draft_follow_up_plan, generate_inspection_plan
from app.safety.simulation_records import list_reports, reset_demo_outcomes
from app.safety.work_status import save_work_status
from app.safety.scenarios import (
    SCENARIO_TITLES,
    compose_worklist,
    evaluate_scenario,
    get_scenario,
    list_scenario_ids,
    sample_scenario_ids,
)
from app.safety.serialize import scenario_detail_payload, worklist_payload

router = APIRouter(prefix="/safety", tags=["safety"])


class WorklistRequest(BaseModel):
    scenario_ids: Optional[List[str]] = None
    sample_size: Optional[int] = Field(default=None, ge=0)
    seed: Optional[int] = None


@router.get("/scenarios")
def list_safety_scenarios() -> dict:
    items = []
    for scenario_id in list_scenario_ids():
        snapshot = get_scenario(scenario_id)
        assessment = evaluate_scenario(scenario_id)
        items.append(
            {
                "scenario_id": scenario_id,
                "title": SCENARIO_TITLES[scenario_id],
                "asset_id": snapshot.asset_id,
                "asset_type": snapshot.asset_type,
                "binding_provenance": snapshot.binding_provenance,
                "virtual_bind": snapshot.binding_provenance == "virtual_bind",
                "safety_grade": assessment.safety_grade,
                "info_gap": list(assessment.info_gap),
            }
        )
    return {"scenarios": items}


@router.get("/scenarios/{scenario_id}")
def get_safety_scenario(scenario_id: str) -> dict:
    try:
        get_scenario(scenario_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"Unknown scenario_id: {scenario_id}") from exc
    assessment = evaluate_scenario(scenario_id)
    return scenario_detail_payload(scenario_id, assessment)


@router.post("/worklist")
def post_safety_worklist(body: WorklistRequest) -> dict:
    has_ids = body.scenario_ids is not None
    has_sample = body.sample_size is not None
    if has_ids == has_sample:
        raise HTTPException(
            status_code=400,
            detail="Provide either scenario_ids or sample_size, not both or neither.",
        )

    if has_sample:
        seed = 0 if body.seed is None else body.seed
        try:
            ids = sample_scenario_ids(body.sample_size, seed=seed)
            worklist = compose_worklist(ids)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return worklist_payload(worklist, scenario_ids=ids, sampled=True, seed=seed)

    try:
        worklist = compose_worklist(body.scenario_ids or [])
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return worklist_payload(
        worklist,
        scenario_ids=list(body.scenario_ids or []),
        sampled=False,
        seed=None,
    )


class ConfirmationRequest(BaseModel):
    user_class: str


@router.get("/confirmations/{scenario_id}")
def get_confirmation(scenario_id: str) -> dict:
    try:
        get_scenario(scenario_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"Unknown scenario_id: {scenario_id}") from exc
    return {"confirmation": confirmation_view(scenario_id)}


@router.put("/confirmations/{scenario_id}")
def put_confirmation(scenario_id: str, body: ConfirmationRequest) -> dict:
    try:
        view = save_confirmation(scenario_id, body.user_class)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"Unknown scenario_id: {scenario_id}") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return view


class WorkStatusRequest(BaseModel):
    work_status: str


@router.put("/work-status/{scenario_id}")
def put_work_status(scenario_id: str, body: WorkStatusRequest) -> dict:
    try:
        return save_work_status(scenario_id, body.work_status)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"Unknown scenario_id: {scenario_id}") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/confirmations/{scenario_id}")
def delete_confirmation(scenario_id: str) -> dict:
    try:
        reset_confirmation(scenario_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"Unknown scenario_id: {scenario_id}") from exc
    return {"confirmation": None}


class InspectionSessionCreate(BaseModel):
    site_id: str
    scenario_ids: List[str]
    weather: Optional[dict] = None


class InspectionSessionPatch(BaseModel):
    step: Optional[int] = None
    asset_index: Optional[int] = None
    review_index: Optional[int] = None
    focus: Optional[str] = None
    return_to_review: Optional[bool] = None
    urgent_responses: Optional[dict] = None
    drafts: Optional[dict] = None
    weather: Optional[dict] = None
    selected_ids: Optional[List[str]] = None
    execution_order: Optional[List[str]] = None
    plan_assignee: Optional[str] = None
    instructions: Optional[dict] = None


@router.get("/inspection-sessions")
def get_inspection_sessions(site_id: Optional[str] = None, status: Optional[str] = None) -> dict:
    return {"sessions": list_sessions(site_id, status)}


@router.post("/inspection-sessions")
def post_inspection_session(body: InspectionSessionCreate) -> dict:
    try:
        return create_session(body.site_id, body.scenario_ids, body.weather)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"Unknown scenario_id: {exc}") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/inspection-sessions/{session_id}")
def get_inspection_session(session_id: str) -> dict:
    try:
        return get_session(session_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Unknown inspection session") from exc


@router.put("/inspection-sessions/{session_id}")
def put_inspection_session(session_id: str, body: InspectionSessionPatch) -> dict:
    try:
        return save_session(session_id, body.model_dump(exclude_unset=True))
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Unknown inspection session") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/inspection-sessions/{session_id}/submit")
def post_inspection_session_submit(session_id: str) -> dict:
    try:
        return submit_session(session_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Unknown inspection session") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/field-execution")
def get_field_execution(session_id: str) -> dict:
    return {"records": list_execution(session_id)}


@router.get("/reports")
def get_reports(site_id: Optional[str] = None) -> dict:
    return {"reports": list_reports(site_id)}


@router.post("/demo-reset")
def post_demo_reset() -> dict:
    return reset_demo_outcomes()


class FieldExecutionPut(BaseModel):
    stage: str
    delay_minutes: Optional[int] = None
    delay_reason: Optional[str] = None
    findings_note: Optional[str] = None
    action_taken: Optional[str] = None
    field_follow_up: Optional[bool] = None
    register_report: Optional[bool] = None


@router.put("/field-execution/{session_id}/{scenario_id}")
def put_field_execution(session_id: str, scenario_id: str, body: FieldExecutionPut) -> dict:
    try:
        return save_execution(session_id, scenario_id, body.model_dump(exclude_unset=True))
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Unknown inspection session") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/follow-ups")
def get_follow_ups(session_id: Optional[str] = None) -> dict:
    return {"tasks": list_follow_ups(session_id)}


class FollowUpCreate(BaseModel):
    session_id: str
    scenario_id: str
    title: str
    detail: Optional[str] = ""
    assignee: Optional[str] = ""
    due_at: Optional[str] = None


@router.post("/follow-ups")
def post_follow_up(body: FollowUpCreate) -> dict:
    try:
        return create_follow_up(body.model_dump())
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Unknown inspection session") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


class FollowUpPatch(BaseModel):
    status: Optional[str] = None
    result_note: Optional[str] = None
    assignee: Optional[str] = None
    due_at: Optional[str] = None
    detail: Optional[str] = None


class PlanGenerateRequest(BaseModel):
    site_id: str
    scenario_ids: List[str]


class FollowUpDraftRequest(BaseModel):
    source_session_id: str
    scenario_ids: List[str]


@router.post("/inspection-plans/generate")
def post_generate_plan(body: PlanGenerateRequest) -> dict:
    try:
        return generate_inspection_plan(body.site_id, body.scenario_ids)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Unknown scenario") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/inspection-plans/follow-up")
def post_follow_up_plan(body: FollowUpDraftRequest) -> dict:
    try:
        return draft_follow_up_plan(body.source_session_id, body.scenario_ids)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Unknown inspection session") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.put("/follow-ups/{task_id}")
def put_follow_up(task_id: str, body: FollowUpPatch) -> dict:
    try:
        return update_follow_up(task_id, body.model_dump(exclude_unset=True))
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Unknown follow-up task") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
