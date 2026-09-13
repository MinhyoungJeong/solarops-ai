from pydantic import BaseModel, Field
from fastapi import APIRouter

from app.mock_data import get_agent_reply

router = APIRouter(prefix="/agent", tags=["agent"])


class AgentQueryRequest(BaseModel):
    question: str = Field(..., min_length=1)


@router.post("/query")
def query_agent(body: AgentQueryRequest) -> dict:
    return get_agent_reply(body.question)
