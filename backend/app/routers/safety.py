from typing import List, Literal, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.safety.optimize import optimize_safety_inspection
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


class SafetyOptimizeRequest(BaseModel):
    scenario_ids: Optional[List[str]] = None
    sample_size: Optional[int] = Field(default=None, ge=0)
    seed: Optional[int] = None
    available_minutes: int = Field(..., ge=0)
    optimization_mode: Literal["safety_inspection"] = "safety_inspection"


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


@router.post("/optimize")
def post_safety_optimize(body: SafetyOptimizeRequest) -> dict:
    if body.optimization_mode != "safety_inspection":
        raise HTTPException(
            status_code=400,
            detail="optimization_mode must be safety_inspection. Demo /api/optimize is unchanged.",
        )

    has_ids = body.scenario_ids is not None
    has_sample = body.sample_size is not None
    if has_ids == has_sample:
        raise HTTPException(
            status_code=400,
            detail="Provide either scenario_ids or sample_size, not both or neither.",
        )

    sampled = False
    seed: Optional[int] = None
    if has_sample:
        seed = 0 if body.seed is None else body.seed
        try:
            ids = sample_scenario_ids(body.sample_size, seed=seed)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        sampled = True
    else:
        ids = list(body.scenario_ids or [])
        try:
            for scenario_id in ids:
                get_scenario(scenario_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    result = optimize_safety_inspection(ids, body.available_minutes)
    result["scenario_ids"] = ids
    result["sampled"] = sampled
    result["seed"] = seed
    return result
