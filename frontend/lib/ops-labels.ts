import type { SafetyGrade, SafetyOptimizeAsset } from "./types";

export function gradeLabel(grade: SafetyGrade) {
  switch (grade) {
    case "A":
      return "긴급 대응";
    case "B":
      return "점검 필요";
    case "C":
      return "일반 점검";
    default:
      return "추가 확인";
  }
}

export function cpLabel(status: SafetyOptimizeAsset["cp_status"]) {
  switch (status) {
    case "single":
      return "단일 후보";
    case "top2":
      return "후보 2개";
    case "uncertain":
      return "판단 보류";
    default:
      return "열화상 없음";
  }
}

export function taskLabel(taskType: string) {
  switch (taskType) {
    case "electrical_inspection":
      return "전기 점검";
    case "thermal_inspection":
      return "열화상 점검";
    case "diagnostic_review":
      return "추가 진단";
    case "circuit_emergency":
      return "회로 긴급 확인";
    case "circuit_review":
      return "회로 확인";
    default:
      return "점검";
  }
}

export function planStatus(asset: SafetyOptimizeAsset) {
  if (asset.in_inspection_plan) return "점검 대상 선정";
  if (asset.in_urgent_review) return "긴급 대응";
  if (asset.in_diagnostic_review) return "추가 진단";
  return "계획 미포함";
}

export function shortReason(asset: SafetyOptimizeAsset) {
  if (asset.asset_id.includes("INSULATION")) return "절연 이상";
  if (asset.task_type === "circuit_emergency") return "회로 아크 위험";
  if (asset.task_type === "circuit_review") return "회로 확인";
  if (asset.in_urgent_review && asset.asset_type !== "panel") {
    return "회로 설비 · 위치 미확인";
  }
  if (asset.cp_status === "top2") return "결함 유형 후보 2개 · 추가 확인";
  if (asset.cp_status === "uncertain") return "AI 판단 보류 · 추가 확인";
  if (asset.in_needs_review) return "정보 부족 · 안전으로 보지 않음";
  if (asset.task_type === "electrical_inspection") return "전기적 이상 확인";
  if (asset.predicted_class && asset.predicted_class !== "No-Anomaly") {
    return `${asset.predicted_class} 현장 점검`;
  }
  return "안전 등급에 따른 점검";
}
