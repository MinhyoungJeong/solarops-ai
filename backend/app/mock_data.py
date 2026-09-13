"""Mock fleet snapshot. Shape matches frontend/lib/mock-data.ts."""

from __future__ import annotations

from typing import Any

PANELS: list[dict[str, Any]] = [
    {
        "id": "PV-001",
        "status": "normal",
        "fault_type": None,
        "confidence": 0.98,
        "thermal_image_url": "/thermal/pv-001.svg",
        "expected_kw": 4.1,
        "simulated_observed_kw": 4.08,
        "estimated_deviation_pct": -0.5,
        "expected_recovery_kw": 0.0,
        "repair_minutes": 15,
        "is_simulated": True,
        "priority": "low",
        "location": "Array A · Row 1",
        "string_id": "S-A01",
        "last_inspected": "2026-09-10",
    },
    {
        "id": "PV-003",
        "status": "normal",
        "fault_type": None,
        "confidence": 0.97,
        "thermal_image_url": "/thermal/pv-003.svg",
        "expected_kw": 4.0,
        "simulated_observed_kw": 3.98,
        "estimated_deviation_pct": -0.5,
        "expected_recovery_kw": 0.0,
        "repair_minutes": 15,
        "is_simulated": True,
        "priority": "low",
        "location": "Array A · Row 3",
        "string_id": "S-A03",
        "last_inspected": "2026-09-08",
    },
    {
        "id": "PV-008",
        "status": "normal",
        "fault_type": None,
        "confidence": 0.96,
        "thermal_image_url": "/thermal/pv-008.svg",
        "expected_kw": 4.1,
        "simulated_observed_kw": 4.1,
        "estimated_deviation_pct": 0.0,
        "expected_recovery_kw": 0.0,
        "repair_minutes": 15,
        "is_simulated": True,
        "priority": "low",
        "location": "Array B · Row 2",
        "string_id": "S-B08",
        "last_inspected": "2026-09-09",
    },
    {
        "id": "PV-012",
        "status": "known_anomaly",
        "fault_type": "Soiling",
        "confidence": 0.84,
        "thermal_image_url": "/thermal/pv-012.svg",
        "expected_kw": 4.0,
        "simulated_observed_kw": 3.7,
        "estimated_deviation_pct": -7.5,
        "expected_recovery_kw": 0.3,
        "repair_minutes": 20,
        "is_simulated": True,
        "priority": "low",
        "location": "Array B · Row 4",
        "string_id": "S-B12",
        "last_inspected": "2026-09-11",
    },
    {
        "id": "PV-015",
        "status": "normal",
        "fault_type": None,
        "confidence": 0.95,
        "thermal_image_url": "/thermal/pv-015.svg",
        "expected_kw": 4.05,
        "simulated_observed_kw": 4.02,
        "estimated_deviation_pct": -0.7,
        "expected_recovery_kw": 0.0,
        "repair_minutes": 15,
        "is_simulated": True,
        "priority": "low",
        "location": "Array C · Row 1",
        "string_id": "S-C15",
        "last_inspected": "2026-09-07",
    },
    {
        "id": "PV-027",
        "status": "known_anomaly",
        "fault_type": "Hot Spot",
        "confidence": 0.962,
        "thermal_image_url": "/thermal/pv-027.svg",
        "expected_kw": 4.1,
        "simulated_observed_kw": 3.3,
        "estimated_deviation_pct": -19.5,
        "expected_recovery_kw": 1.2,
        "repair_minutes": 90,
        "is_simulated": True,
        "priority": "critical",
        "location": "Array C · Row 3",
        "string_id": "S-C27",
        "last_inspected": "2026-09-11",
    },
    {
        "id": "PV-033",
        "status": "normal",
        "fault_type": None,
        "confidence": 0.99,
        "thermal_image_url": "/thermal/pv-033.svg",
        "expected_kw": 4.1,
        "simulated_observed_kw": 4.07,
        "estimated_deviation_pct": -0.7,
        "expected_recovery_kw": 0.0,
        "repair_minutes": 15,
        "is_simulated": True,
        "priority": "low",
        "location": "Array D · Row 1",
        "string_id": "S-D33",
        "last_inspected": "2026-09-10",
    },
    {
        "id": "PV-044",
        "status": "known_anomaly",
        "fault_type": "Shadowing",
        "confidence": 0.89,
        "thermal_image_url": "/thermal/pv-044.svg",
        "expected_kw": 4.0,
        "simulated_observed_kw": 3.5,
        "estimated_deviation_pct": -12.5,
        "expected_recovery_kw": 0.5,
        "repair_minutes": 15,
        "is_simulated": True,
        "priority": "medium",
        "location": "Array D · Row 4",
        "string_id": "S-D44",
        "last_inspected": "2026-09-11",
    },
    {
        "id": "PV-054",
        "status": "unknown_anomaly",
        "fault_type": None,
        "confidence": None,
        "thermal_image_url": "/thermal/pv-054.svg",
        "expected_kw": 4.1,
        "simulated_observed_kw": 3.9,
        "estimated_deviation_pct": -4.9,
        "expected_recovery_kw": 0.0,
        "repair_minutes": 30,
        "is_simulated": True,
        "priority": "medium",
        "location": "Array E · Row 2",
        "string_id": "S-E54",
        "last_inspected": "2026-09-11",
    },
    {
        "id": "PV-058",
        "status": "normal",
        "fault_type": None,
        "confidence": 0.97,
        "thermal_image_url": "/thermal/pv-058.svg",
        "expected_kw": 4.0,
        "simulated_observed_kw": 3.99,
        "estimated_deviation_pct": -0.3,
        "expected_recovery_kw": 0.0,
        "repair_minutes": 15,
        "is_simulated": True,
        "priority": "low",
        "location": "Array E · Row 3",
        "string_id": "S-E58",
        "last_inspected": "2026-09-08",
    },
    {
        "id": "PV-071",
        "status": "known_anomaly",
        "fault_type": "Cracking",
        "confidence": 0.91,
        "thermal_image_url": "/thermal/pv-071.svg",
        "expected_kw": 4.1,
        "simulated_observed_kw": 3.2,
        "estimated_deviation_pct": -22.0,
        "expected_recovery_kw": 0.9,
        "repair_minutes": 120,
        "is_simulated": True,
        "priority": "medium",
        "location": "Array F · Row 2",
        "string_id": "S-F71",
        "last_inspected": "2026-09-11",
    },
    {
        "id": "PV-081",
        "status": "normal",
        "fault_type": None,
        "confidence": 0.96,
        "thermal_image_url": "/thermal/pv-081.svg",
        "expected_kw": 4.05,
        "simulated_observed_kw": 4.03,
        "estimated_deviation_pct": -0.5,
        "expected_recovery_kw": 0.0,
        "repair_minutes": 15,
        "is_simulated": True,
        "priority": "low",
        "location": "Array F · Row 5",
        "string_id": "S-F81",
        "last_inspected": "2026-09-09",
    },
]

SUMMARY_FIELDS = ("id", "status", "fault_type", "confidence")
DETAIL_FIELDS = (
    "id",
    "status",
    "thermal_image_url",
    "fault_type",
    "confidence",
    "expected_kw",
    "simulated_observed_kw",
    "estimated_deviation_pct",
    "expected_recovery_kw",
    "repair_minutes",
    "is_simulated",
    "priority",
)


def list_panels() -> list[dict[str, Any]]:
    return [{field: panel[field] for field in SUMMARY_FIELDS} for panel in PANELS]


def get_panel(panel_id: str) -> dict[str, Any] | None:
    for panel in PANELS:
        if panel["id"] == panel_id:
            return {field: panel[field] for field in DETAIL_FIELDS}
    return None


def optimize_maintenance(available_minutes: int) -> dict[str, Any]:
    candidates = []
    for panel in PANELS:
        recovery = panel["expected_recovery_kw"]
        if recovery <= 0:
            continue
        candidates.append(
            {
                "id": panel["id"],
                "expected_recovery_kw": recovery,
                "repair_minutes": panel["repair_minutes"],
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
    }


def get_agent_reply(question: str) -> dict[str, Any]:
    critical = [panel["id"] for panel in PANELS if panel["priority"] == "critical"]
    unknown = [
        panel["id"] for panel in PANELS if panel["status"] == "unknown_anomaly"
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
                "Simulated operational scenario: with a 180-minute maintenance "
                f"window, the 0-1 knapsack mock selects {', '.join(selected_ids)}. "
                f"Combined estimated recovery is {result['total_recovery_kw']} kW "
                "versus the expected baseline. Unknown anomalies stay queued for "
                "a second pass."
            ),
            "tools_called": ["get_panels", "simulate_energy", "optimize"],
            "recommended_panels": selected_ids,
            "is_simulated": True,
        }

    return {
        "answer": (
            "Simulated operational scenario: "
            f"{', '.join(critical)} should be inspected first (Hot Spot). "
            f"Unknown anomaly queued separately: {', '.join(unknown)}. "
            "Generation-impact figures are literature-based estimates, "
            "not field meter readings."
        ),
        "tools_called": ["get_panels", "simulate_energy"],
        "recommended_panels": [*critical, *unknown],
        "is_simulated": True,
    }
