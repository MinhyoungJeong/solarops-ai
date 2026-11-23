import type { SafetyGrade, SafetyOptimizeAsset } from "./types";

export function gradeLabel(grade: SafetyGrade) {
  switch (grade) {
    case "A":
      return "Urgent";
    case "B":
      return "Inspect";
    case "C":
      return "Routine";
    default:
      return "Review";
  }
}

export function cpLabel(status: SafetyOptimizeAsset["cp_status"]) {
  switch (status) {
    case "single":
      return "Single candidate";
    case "top2":
      return "Top-2 candidates";
    case "uncertain":
      return "Uncertain";
    default:
      return "No thermal";
  }
}

export function taskLabel(taskType: string) {
  switch (taskType) {
    case "electrical_inspection":
      return "Electrical inspection";
    case "thermal_inspection":
      return "Thermal inspection";
    case "diagnostic_review":
      return "Diagnostic review";
    case "circuit_emergency":
      return "Circuit emergency";
    case "circuit_review":
      return "Circuit review";
    default:
      return "Inspection";
  }
}

export function planStatus(asset: SafetyOptimizeAsset) {
  if (asset.in_inspection_plan) return "In plan";
  if (asset.in_urgent_review) return "Urgent response";
  if (asset.in_diagnostic_review) return "Diagnostic review";
  return "Not in plan";
}

export function shortReason(asset: SafetyOptimizeAsset) {
  if (asset.asset_id.includes("INSULATION")) return "Insulation fault";
  if (asset.task_type === "circuit_emergency") return "Circuit arc risk";
  if (asset.task_type === "circuit_review") return "Circuit review";
  if (asset.in_urgent_review && asset.asset_type !== "panel") {
    return "Circuit asset · location unknown";
  }
  if (asset.cp_status === "top2") return "Two defect candidates · needs review";
  if (asset.cp_status === "uncertain") return "AI held · needs review";
  if (asset.in_needs_review) return "Insufficient evidence · not treated as safe";
  if (asset.task_type === "electrical_inspection") return "Electrical anomaly confirmed";
  if (asset.predicted_class && asset.predicted_class !== "No-Anomaly") {
    return `${asset.predicted_class} field inspection`;
  }
  return "Inspect by safety grade";
}
