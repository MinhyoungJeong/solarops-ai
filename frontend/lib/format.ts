import type { PanelStatus, Priority } from "./types";

export function formatPercent(value: number, digits = 1) {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}%`;
}

export function formatConfidence(value: number | null) {
  if (value === null) return "—";
  const pct = Math.round(value * 1000) / 10;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

export function formatKw(value: number) {
  return `${value.toFixed(2)} kW`;
}

export function statusLabel(status: PanelStatus) {
  switch (status) {
    case "normal":
      return "Normal";
    case "known_anomaly":
      return "Known Anomaly";
    case "unknown_anomaly":
      return "Unknown Anomaly";
  }
}

export function priorityLabel(priority: Priority) {
  switch (priority) {
    case "critical":
      return "Critical";
    case "medium":
      return "Medium";
    case "low":
      return "Low";
  }
}
