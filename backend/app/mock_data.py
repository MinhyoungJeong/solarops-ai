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

PANEL_META: list[dict[str, Any]] = [
    {
        "id": "PV-6225",
        "image_name": "6225_Cell.jpg",
        "true_label": "Cell",
        "unknown": False,
        "location": "Array A · Row 2",
        "string_id": "S-A25",
    },
    {
        "id": "PV-4538",
        "image_name": "4538_Cell-Multi.jpg",
        "true_label": "Cell-Multi",
        "unknown": False,
        "location": "Array A · Row 4",
        "string_id": "S-A38",
    },
    {
        "id": "PV-7655",
        "image_name": "7655_Cracking.jpg",
        "true_label": "Cracking",
        "unknown": False,
        "location": "Array B · Row 1",
        "string_id": "S-B55",
    },
    {
        "id": "PV-2289",
        "image_name": "2289_Diode.jpg",
        "true_label": "Diode",
        "unknown": False,
        "location": "Array B · Row 3",
        "string_id": "S-B89",
    },
    {
        "id": "PV-951",
        "image_name": "951_Diode-Multi.jpg",
        "true_label": "Diode-Multi",
        "unknown": False,
        "location": "Array C · Row 1",
        "string_id": "S-C51",
    },
    {
        "id": "PV-6969",
        "image_name": "6969_Hot-Spot.jpg",
        "true_label": "Hot-Spot",
        "unknown": False,
        "location": "Array C · Row 3",
        "string_id": "S-C69",
    },
    {
        "id": "PV-8034",
        "image_name": "8034_Hot-Spot-Multi.jpg",
        "true_label": "Hot-Spot-Multi",
        "unknown": False,
        "location": "Array D · Row 1",
        "string_id": "S-D34",
    },
    {
        "id": "PV-17540",
        "image_name": "17540_No-Anomaly.jpg",
        "true_label": "No-Anomaly",
        "unknown": False,
        "location": "Array D · Row 4",
        "string_id": "S-D40",
    },
    {
        "id": "PV-609",
        "image_name": "609_Offline-Module.jpg",
        "true_label": "Offline-Module",
        "unknown": False,
        "location": "Array E · Row 1",
        "string_id": "S-E09",
    },
    {
        "id": "PV-2694",
        "image_name": "2694_Shadowing.jpg",
        "true_label": "Shadowing",
        "unknown": False,
        "location": "Array E · Row 3",
        "string_id": "S-E94",
    },
    {
        "id": "PV-8251",
        "image_name": "8251_Soiling.jpg",
        "true_label": "Soiling",
        "unknown": False,
        "location": "Array F · Row 2",
        "string_id": "S-F51",
    },
    {
        "id": "PV-8482",
        "image_name": "8482_Vegetation.jpg",
        "true_label": "Vegetation",
        "unknown": False,
        "location": "Array F · Row 5",
        "string_id": "S-F82",
    },
    {
        "id": "PV-945",
        "image_name": "945_Diode-Multi_UNKNOWN.jpg",
        "true_label": "Diode-Multi",
        "unknown": True,
        "location": "Array G · Row 1",
        "string_id": "S-G45",
    },
]

_INFERENCE_CACHE: dict[str, dict[str, Any]] = {}


def _simulation_fields(true_label: str, unknown: bool) -> dict[str, Any]:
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
        image_path = GALLERY_DIR / meta["image_name"]
        _INFERENCE_CACHE[panel_id] = infer_image(
            image_path, unknown=bool(meta["unknown"])
        )
    return _INFERENCE_CACHE[panel_id]


def _compose(meta: dict[str, Any]) -> dict[str, Any]:
    detection = _detect(meta)
    unknown = bool(meta["unknown"])
    predicted = detection["predicted_class"]

    if unknown:
        status = "unknown_anomaly"
        fault_type = None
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
        "reconstruction_error": detection["reconstruction_error"],
        "is_anomaly_flagged": detection["is_anomaly_flagged"],
        "reliability_tier": detection["reliability_tier"],
        "inference_model": detection["inference_model"],
        "inference_source": detection["inference_source"],
        "true_label": meta["true_label"],
        "thermal_image_url": f"/demo-gallery/{meta['image_name']}",
        "location": meta["location"],
        "string_id": meta["string_id"],
        "is_simulated": False,
        **_simulation_fields(meta["true_label"], unknown),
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
        if meta["unknown"] or meta["true_label"] not in KNAPSACK_CLASSES:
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
        if not meta["unknown"]
        and SIM_BY_CLASS.get(meta["true_label"], {}).get("priority") == "critical"
    ]
    unknown = [meta["id"] for meta in PANEL_META if meta["unknown"]]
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
                "Simulated operational scenario: detection labels come from the "
                "trained CNN/AE, but recovery kW and repair minutes are literature "
                f"assumptions. With a 180-minute window the knapsack selects "
                f"{', '.join(selected_ids)}. Combined estimated recovery is "
                f"{result['total_recovery_kw']} kW. Unknown anomalies stay queued."
            ),
            "tools_called": ["get_panels", "simulate_energy", "optimize"],
            "recommended_panels": selected_ids,
            "is_simulated": True,
        }

    return {
        "answer": (
            "Detection is from the trained models. "
            f"{', '.join(critical)} is the highest-priority simulated repair "
            f"(Hot-Spot). Unknown anomaly queued separately: {', '.join(unknown)}. "
            "Generation-impact figures are literature-based estimates, not "
            "field meter readings."
        ),
        "tools_called": ["get_panels", "simulate_energy"],
        "recommended_panels": [*critical, *unknown],
        "is_simulated": True,
    }
