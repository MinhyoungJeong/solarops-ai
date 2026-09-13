/**
 * Local snapshot kept as a reference for the backend mock.
 * Screens now fetch from FastAPI via `lib/api.ts`.
 */
import type { AgentReply, Panel, PanelDetail } from "./types";

export const panels: PanelDetail[] = [
  {
    id: "PV-001",
    status: "normal",
    fault_type: null,
    confidence: 0.98,
    thermal_image_url: "/thermal/pv-001.svg",
    expected_kw: 4.1,
    simulated_observed_kw: 4.08,
    estimated_deviation_pct: -0.5,
    expected_recovery_kw: 0.0,
    repair_minutes: 15,
    is_simulated: true,
    priority: "low",
    location: "Array A · Row 1",
    string_id: "S-A01",
    last_inspected: "2026-09-10",
  },
  {
    id: "PV-003",
    status: "normal",
    fault_type: null,
    confidence: 0.97,
    thermal_image_url: "/thermal/pv-003.svg",
    expected_kw: 4.0,
    simulated_observed_kw: 3.98,
    estimated_deviation_pct: -0.5,
    expected_recovery_kw: 0.0,
    repair_minutes: 15,
    is_simulated: true,
    priority: "low",
    location: "Array A · Row 3",
    string_id: "S-A03",
    last_inspected: "2026-09-08",
  },
  {
    id: "PV-008",
    status: "normal",
    fault_type: null,
    confidence: 0.96,
    thermal_image_url: "/thermal/pv-008.svg",
    expected_kw: 4.1,
    simulated_observed_kw: 4.1,
    estimated_deviation_pct: 0.0,
    expected_recovery_kw: 0.0,
    repair_minutes: 15,
    is_simulated: true,
    priority: "low",
    location: "Array B · Row 2",
    string_id: "S-B08",
    last_inspected: "2026-09-09",
  },
  {
    id: "PV-012",
    status: "known_anomaly",
    fault_type: "Soiling",
    confidence: 0.84,
    thermal_image_url: "/thermal/pv-012.svg",
    expected_kw: 4.0,
    simulated_observed_kw: 3.7,
    estimated_deviation_pct: -7.5,
    expected_recovery_kw: 0.3,
    repair_minutes: 20,
    is_simulated: true,
    priority: "low",
    location: "Array B · Row 4",
    string_id: "S-B12",
    last_inspected: "2026-09-11",
  },
  {
    id: "PV-015",
    status: "normal",
    fault_type: null,
    confidence: 0.95,
    thermal_image_url: "/thermal/pv-015.svg",
    expected_kw: 4.05,
    simulated_observed_kw: 4.02,
    estimated_deviation_pct: -0.7,
    expected_recovery_kw: 0.0,
    repair_minutes: 15,
    is_simulated: true,
    priority: "low",
    location: "Array C · Row 1",
    string_id: "S-C15",
    last_inspected: "2026-09-07",
  },
  {
    id: "PV-027",
    status: "known_anomaly",
    fault_type: "Hot Spot",
    confidence: 0.962,
    thermal_image_url: "/thermal/pv-027.svg",
    expected_kw: 4.1,
    simulated_observed_kw: 3.3,
    estimated_deviation_pct: -19.5,
    expected_recovery_kw: 1.2,
    repair_minutes: 90,
    is_simulated: true,
    priority: "critical",
    location: "Array C · Row 3",
    string_id: "S-C27",
    last_inspected: "2026-09-11",
  },
  {
    id: "PV-033",
    status: "normal",
    fault_type: null,
    confidence: 0.99,
    thermal_image_url: "/thermal/pv-033.svg",
    expected_kw: 4.1,
    simulated_observed_kw: 4.07,
    estimated_deviation_pct: -0.7,
    expected_recovery_kw: 0.0,
    repair_minutes: 15,
    is_simulated: true,
    priority: "low",
    location: "Array D · Row 1",
    string_id: "S-D33",
    last_inspected: "2026-09-10",
  },
  {
    id: "PV-044",
    status: "known_anomaly",
    fault_type: "Shadowing",
    confidence: 0.89,
    thermal_image_url: "/thermal/pv-044.svg",
    expected_kw: 4.0,
    simulated_observed_kw: 3.5,
    estimated_deviation_pct: -12.5,
    expected_recovery_kw: 0.5,
    repair_minutes: 15,
    is_simulated: true,
    priority: "medium",
    location: "Array D · Row 4",
    string_id: "S-D44",
    last_inspected: "2026-09-11",
  },
  {
    id: "PV-054",
    status: "unknown_anomaly",
    fault_type: null,
    confidence: null,
    thermal_image_url: "/thermal/pv-054.svg",
    expected_kw: 4.1,
    simulated_observed_kw: 3.9,
    estimated_deviation_pct: -4.9,
    expected_recovery_kw: 0.0,
    repair_minutes: 30,
    is_simulated: true,
    priority: "medium",
    location: "Array E · Row 2",
    string_id: "S-E54",
    last_inspected: "2026-09-11",
  },
  {
    id: "PV-058",
    status: "normal",
    fault_type: null,
    confidence: 0.97,
    thermal_image_url: "/thermal/pv-058.svg",
    expected_kw: 4.0,
    simulated_observed_kw: 3.99,
    estimated_deviation_pct: -0.3,
    expected_recovery_kw: 0.0,
    repair_minutes: 15,
    is_simulated: true,
    priority: "low",
    location: "Array E · Row 3",
    string_id: "S-E58",
    last_inspected: "2026-09-08",
  },
  {
    id: "PV-071",
    status: "known_anomaly",
    fault_type: "Cracking",
    confidence: 0.91,
    thermal_image_url: "/thermal/pv-071.svg",
    expected_kw: 4.1,
    simulated_observed_kw: 3.2,
    estimated_deviation_pct: -22.0,
    expected_recovery_kw: 0.9,
    repair_minutes: 120,
    is_simulated: true,
    priority: "medium",
    location: "Array F · Row 2",
    string_id: "S-F71",
    last_inspected: "2026-09-11",
  },
  {
    id: "PV-081",
    status: "normal",
    fault_type: null,
    confidence: 0.96,
    thermal_image_url: "/thermal/pv-081.svg",
    expected_kw: 4.05,
    simulated_observed_kw: 4.03,
    estimated_deviation_pct: -0.5,
    expected_recovery_kw: 0.0,
    repair_minutes: 15,
    is_simulated: true,
    priority: "low",
    location: "Array F · Row 5",
    string_id: "S-F81",
    last_inspected: "2026-09-09",
  },
];

export const panelSummaries: Panel[] = panels.map(
  ({ id, status, fault_type, confidence }) => ({
    id,
    status: status ?? "normal",
    fault_type,
    confidence,
  }),
);

export function getPanel(id: string) {
  return panels.find((panel) => panel.id === id);
}

export function getDashboardStats() {
  return {
    total: panels.length,
    normal: panels.filter((panel) => panel.status === "normal").length,
    knownAnomaly: panels.filter((panel) => panel.status === "known_anomaly")
      .length,
    unknownAnomaly: panels.filter(
      (panel) => panel.status === "unknown_anomaly",
    ).length,
  };
}

export function getMockAgentReply(question: string): AgentReply {
  const critical = panels
    .filter((panel) => panel.priority === "critical")
    .map((panel) => panel.id);
  const unknown = panels
    .filter((panel) => panel.status === "unknown_anomaly")
    .map((panel) => panel.id);

  const normalized = question.toLowerCase();
  const asksOptimize =
    normalized.includes("minute") ||
    normalized.includes("시간") ||
    normalized.includes("optimize") ||
    normalized.includes("우선") ||
    normalized.includes("3시간") ||
    normalized.includes("180");

  if (asksOptimize) {
    return {
      answer:
        "Simulated operational scenario: with a 180-minute maintenance window, the 0-1 knapsack mock selects PV-027, PV-044, and PV-012. Combined estimated recovery is 2.0 kW versus the expected baseline. Unknown anomalies stay queued for a second pass.",
      tools_called: ["get_panels", "simulate_energy", "optimize"],
      recommended_panels: ["PV-027", "PV-044", "PV-012"],
      is_simulated: true,
    };
  }

  return {
    answer: `Simulated operational scenario: ${critical.join(", ")} should be inspected first (Hot Spot). Unknown anomaly queued separately: ${unknown.join(", ")}. Generation-impact figures are literature-based estimates, not field meter readings.`,
    tools_called: ["get_panels", "simulate_energy"],
    recommended_panels: [...critical, ...unknown],
    is_simulated: true,
  };
}
