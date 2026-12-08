"""Fleet catalog: real thermal images. Energy simulation is not part of this API."""

from __future__ import annotations

from typing import Any

from app.services.inference import GALLERY_DIR, infer_image

# TEST-split demo images from solarops_model/demo_manifest.csv
PANEL_META: list[dict[str, Any]] = [
    {"id": "PV-93", "image_name": "93.jpg", "true_label": "Offline-Module", "location": "Array A · Row 1", "string_id": "S-A93"},
    {"id": "PV-1471", "image_name": "1471.jpg", "true_label": "Diode", "location": "Array A · Row 2", "string_id": "S-A71"},
    {"id": "PV-4057", "image_name": "4057.jpg", "true_label": "Cell-Multi", "location": "Array B · Row 1", "string_id": "S-B57"},
    {"id": "PV-6957", "image_name": "6957.jpg", "true_label": "Hot-Spot", "location": "Array B · Row 3", "string_id": "S-B57H"},
    {"id": "PV-817", "image_name": "817.jpg", "true_label": "Offline-Module", "location": "Array C · Row 1", "string_id": "S-C17"},
    {"id": "PV-2081", "image_name": "2081.jpg", "true_label": "Diode", "location": "Array C · Row 2", "string_id": "S-C81"},
    {"id": "PV-4662", "image_name": "4662.jpg", "true_label": "Cell-Multi", "location": "Array D · Row 1", "string_id": "S-D62"},
    {"id": "PV-6795", "image_name": "6795.jpg", "true_label": "Hot-Spot", "location": "Array D · Row 3", "string_id": "S-D95"},
    {"id": "PV-9085", "image_name": "9085.jpg", "true_label": "Vegetation", "location": "Array E · Row 1", "string_id": "S-E85"},
    {"id": "PV-184", "image_name": "184.jpg", "true_label": "Offline-Module", "location": "Array E · Row 2", "string_id": "S-E84"},
    {"id": "PV-3958", "image_name": "3958.jpg", "true_label": "Cell-Multi", "location": "Array F · Row 1", "string_id": "S-F58"},
    {"id": "PV-6779", "image_name": "6779.jpg", "true_label": "Hot-Spot", "location": "Array F · Row 3", "string_id": "S-F79"},
    {"id": "PV-639", "image_name": "639.jpg", "true_label": "Offline-Module", "location": "Array G · Row 1", "string_id": "S-G39"},
    {"id": "PV-1754", "image_name": "1754.jpg", "true_label": "Diode", "location": "Array G · Row 2", "string_id": "S-G54"},
]

_INFERENCE_CACHE: dict[str, dict[str, Any]] = {}


def _detect(meta: dict[str, Any]) -> dict[str, Any]:
    panel_id = meta["id"]
    if panel_id not in _INFERENCE_CACHE:
        _INFERENCE_CACHE[panel_id] = infer_image(GALLERY_DIR / meta["image_name"])
    return _INFERENCE_CACHE[panel_id]


def _compose(meta: dict[str, Any]) -> dict[str, Any]:
    detection = _detect(meta)
    predicted = detection["predicted_class"]
    display = detection["display"]

    if display == "uncertain":
        status = "unknown_anomaly"
        fault_type = predicted
    elif predicted == "No-Anomaly":
        status = "normal"
        fault_type = None
    else:
        status = "known_anomaly"
        fault_type = predicted

    return {
        "id": meta["id"],
        "status": status,
        "fault_type": fault_type,
        "confidence": detection["confidence"],
        "predicted_class": predicted,
        "top1": detection["top1"],
        "top1_prob": detection["top1_prob"],
        "candidate_set": detection["candidate_set"],
        "set_size": detection["set_size"],
        "display": display,
        "shown_candidates": detection["shown_candidates"],
        "message": detection["message"],
        "reliability_tier": detection["reliability_tier"],
        "inference_model": detection["inference_model"],
        "inference_source": detection["inference_source"],
        "true_label": meta["true_label"],
        "thermal_image_url": f"/demo-gallery/{meta['image_name']}",
        "location": meta["location"],
        "string_id": meta["string_id"],
        "is_simulated": False,
    }


def list_panels() -> list[dict[str, Any]]:
    rows = []
    for meta in PANEL_META:
        panel = _compose(meta)
        rows.append(
            {
                "id": panel["id"],
                "status": panel["status"],
                "fault_type": panel["fault_type"],
                "confidence": panel["confidence"],
                "reliability_tier": panel["reliability_tier"],
                "display": panel["display"],
                "candidate_set": panel["candidate_set"],
                "message": panel["message"],
            }
        )
    return rows


def get_panel(panel_id: str) -> dict[str, Any] | None:
    for meta in PANEL_META:
        if meta["id"] == panel_id:
            return _compose(meta)
    return None


def get_agent_reply(question: str) -> dict[str, Any]:
    unknown = [
        meta["id"]
        for meta in PANEL_META
        if _detect(meta)["display"] == "uncertain"
    ]
    return {
        "answer": (
            "Detection labels come from SolarOpsPredictor (E0 Swin-Tiny + conformal). "
            "Inspection order is the safety worklist: grade A is urgent and is not "
            "given an inspection rank; grade B is listed before grade C; within a grade "
            "the project inspection priority is High, then Medium, then Low, then N/A. "
            "Time limits and assumed recovery kW are not used. "
            f"Uncertain panels stay in diagnostic review: {', '.join(unknown) or 'None'}."
        ),
        "tools_called": ["get_panels", "safety_worklist"],
        "recommended_panels": unknown,
        "is_simulated": False,
    }
