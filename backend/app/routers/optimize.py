from pydantic import BaseModel, Field
from fastapi import APIRouter

from app.mock_data import optimize_maintenance

router = APIRouter(tags=["optimize"])


class OptimizeRequest(BaseModel):
    available_minutes: int = Field(..., ge=0)


@router.post("/optimize")
def optimize(body: OptimizeRequest) -> dict:
    return optimize_maintenance(body.available_minutes)
