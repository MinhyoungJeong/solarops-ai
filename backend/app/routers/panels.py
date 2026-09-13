from fastapi import APIRouter, HTTPException

from app.mock_data import get_panel, list_panels

router = APIRouter(prefix="/panels", tags=["panels"])


@router.get("")
def get_panels() -> list[dict]:
    return list_panels()


@router.get("/{panel_id}")
def get_panel_by_id(panel_id: str) -> dict:
    panel = get_panel(panel_id)
    if panel is None:
        raise HTTPException(status_code=404, detail=f"Panel {panel_id} not found")
    return panel
