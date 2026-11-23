"""Fleet catalog: real thermal images + literature-based energy simulation."""

from __future__ import annotations

from typing import Any

from app.services.inference import GALLERY_DIR, infer_image

# Literature-style loss assumptions used only by the knapsack demo.
# These are not CNN/AE outputs.
SIM_BY_CLASS: dict[str, dict[str, Any]] = {
    "Hot-Spot": {
        "expected_kw": 4.1,
        "expected_recovery_kw": 1.2,
        "repair_minutes": 90,
        "priority": "critical",
    },
    "Cracking": {
        "expected_kw": 4.1,
        "expected_recovery_kw": 0.9,
        "repair_minutes": 120,
        "priority": "medium",
    },
    "Shadowing": {
        "expected_kw": 4.0,
        "expected_recovery_kw": 0.5,
        "repair_minutes": 15,
        "priority": "medium",
    },
    "Soiling": {
        "expected_kw": 4.0,
        "expected_recovery_kw": 0.3,
        "repair_minutes": 20,
        "priority": "low",
    },
    "Cell": {
        "expected_kw": 4.0,
        "expected_recovery_kw": 0.15,
        "repair_minutes": 30,
        "priority": "low",
    },
    "Cell-Multi": {
        "expected_kw": 4.0,
        "expected_recovery_kw": 0.15,
        "repair_minutes": 30,
        "priority": "low",
    },
    "Diode": {
        "expected_kw": 4.1,
        "expected_recovery_kw": 0.15,
        "repair_minutes": 30,
        "priority": "medium",
    },
    "Diode-Multi": {
        "expected_kw": 4.1,
        "expected_recovery_kw": 0.15,
        "repair_minutes": 30,
        "priority": "medium",
    },
    "Hot-Spot-Multi": {
        "expected_kw": 4.1,
        "expected_recovery_kw": 0.15,
        "repair_minutes": 30,
        "priority": "medium",
    },
    "Offline-Module": {
        "expected_kw": 4.1,
        "expected_recovery_kw": 0.15,
        "repair_minutes": 30,
        "priority": "medium",
    },
    "Vegetation": {
        "expected_kw": 4.0,
        "expected_recovery_kw": 0.15,
        "repair_minutes": 30,
        "priority": "low",
    },
}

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


def _simulation_fields(true_label: str, unknown: bool = False) -> dict[str, Any]:
    if unknown or true_label == "No-Anomaly":
        expected = 4.1
        return {
            "expected_kw": expected,
            "simulated_observed_kw": expected,
            "estimated_deviation_pct": 0.0,
            "expected_recovery_kw": 0.0,
            "repair_minutes": 0,
            "priority": "low" if true_label == "No-Anomaly" else "medium",
            "energy_is_simulated": True,
        }

    sim = SIM_BY_CLASS[true_label]
    expected = sim["expected_kw"]
    recovery = sim["expected_recovery_kw"]
    observed = round(expected - recovery, 4)
    deviation = round((-recovery / expected) * 100, 1)
    return {
        "expected_kw": expected,
        "simulated_observed_kw": observed,
        "estimated_deviation_pct": deviation,
        "expected_recovery_kw": recovery,
        "repair_minutes": sim["repair_minutes"],
        "priority": sim["priority"],
        "energy_is_simulated": True,
    }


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
        **_simulation_fields(meta["true_label"]),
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


# Only classes with a material literature-style recovery enter the knapsack.
# That keeps the 180-minute demo on Hot-Spot + Shadowing + Soiling = 2.0 kW.
KNAPSACK_CLASSES = {"Hot-Spot", "Cracking", "Shadowing", "Soiling"}


def optimize_maintenance(available_minutes: int) -> dict[str, Any]:
    candidates = []
    for meta in PANEL_META:
        if meta["true_label"] not in KNAPSACK_CLASSES:
            continue
        if _detect(meta)["display"] == "uncertain":
            continue
        sim = _simulation_fields(meta["true_label"], unknown=False)
        recovery = sim["expected_recovery_kw"]
        if recovery <= 0:
            continue
        candidates.append(
            {
                "id": meta["id"],
                "expected_recovery_kw": recovery,
                "repair_minutes": sim["repair_minutes"],
            }
        )

    n = len(candidates)
    capacity = max(available_minutes, 0)
    dp = [[0.0] * (capacity + 1) for _ in range(n + 1)]

    for i, candidate in enumerate(candidates, start=1):
        minutes = candidate["repair_minutes"]
        value = candidate["expected_recovery_kw"]
        for remaining in range(capacity + 1):
            dp[i][remaining] = dp[i - 1][remaining]
            if minutes <= remaining:
                dp[i][remaining] = max(
                    dp[i][remaining],
                    dp[i - 1][remaining - minutes] + value,
                )

    selected: list[dict[str, Any]] = []
    remaining = capacity
    for i in range(n, 0, -1):
        if dp[i][remaining] != dp[i - 1][remaining]:
            candidate = candidates[i - 1]
            selected.append(candidate)
            remaining -= candidate["repair_minutes"]

    selected.reverse()
    return {
        "selected_panels": selected,
        "total_recovery_kw": round(dp[n][capacity], 4),
        "energy_is_simulated": True,
    }


def get_agent_reply(question: str) -> dict[str, Any]:
    critical = [
        meta["id"]
        for meta in PANEL_META
        if SIM_BY_CLASS.get(meta["true_label"], {}).get("priority") == "critical"
        and _detect(meta)["display"] != "uncertain"
    ]
    unknown = [
        meta["id"]
        for meta in PANEL_META
        if _detect(meta)["display"] == "uncertain"
    ]
    normalized = question.lower()
    asks_optimize = any(
        token in normalized
        for token in ("minute", "시간", "optimize", "우선", "3시간", "180")
    )

    if asks_optimize:
        result = optimize_maintenance(180)
        selected_ids = [panel["id"] for panel in result["selected_panels"]]
        return {
            "answer": (
                "Simulated operational scenario: detection labels come from E0 "
                "Swin-Tiny + conformal Top-2, but recovery kW and repair minutes "
                "are literature assumptions. With a 180-minute window the knapsack "
                f"selects {', '.join(selected_ids)}. Combined estimated recovery is "
                f"{result['total_recovery_kw']} kW. Uncertain panels stay queued."
            ),
            "tools_called": ["get_panels", "simulate_energy", "optimize"],
            "recommended_panels": selected_ids,
            "is_simulated": True,
        }

    return {
        "answer": (
            "Detection is from SolarOpsPredictor (E0 Swin-Tiny + conformal). "
            f"{', '.join(critical) or 'None'} is the highest-priority simulated "
            f"repair (Hot-Spot). Uncertain panels queued separately: "
            f"{', '.join(unknown) or 'None'}. Generation-impact figures are "
            "literature-based estimates, not field meter readings."
        ),
        "tools_called": ["get_panels", "simulate_energy"],
        "recommended_panels": [*critical, *unknown],
        "is_simulated": True,
    }
