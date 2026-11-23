export type PanelStatus = "normal" | "known_anomaly" | "unknown_anomaly";
export type Priority = "critical" | "medium" | "low";

export type Panel = {
  id: string;
  status: PanelStatus;
  fault_type: string | null;
  confidence: number | null;
  reliability_tier?: string;
  display?: string;
  candidate_set?: string[];
  message?: string;
};

export type PanelDetail = {
  id: string;
  thermal_image_url: string;
  fault_type: string | null;
  confidence: number | null;
  predicted_class?: string;
  top1?: string;
  top1_prob?: number;
  candidate_set?: string[];
  set_size?: number;
  display?: string;
  shown_candidates?: string[];
  message?: string;
  reconstruction_error?: number;
  is_anomaly_flagged?: boolean;
  reliability_tier?: string;
  inference_model?: string;
  inference_source?: string;
  true_label?: string;
  expected_kw: number;
  simulated_observed_kw: number;
  estimated_deviation_pct: number;
  expected_recovery_kw?: number;
  repair_minutes?: number;
  energy_is_simulated?: boolean;
  is_simulated: boolean;
  priority: Priority;
  status?: PanelStatus;
  location?: string;
  string_id?: string;
  last_inspected?: string;
};

export type AgentReply = {
  answer: string;
  tools_called: string[];
  recommended_panels: string[];
  is_simulated: boolean;
};

export type OptimizeResult = {
  selected_panels: {
    id: string;
    expected_recovery_kw: number;
    repair_minutes: number;
  }[];
  total_recovery_kw: number;
};

export type SafetyGrade = "A" | "B" | "C" | null;

export type SafetyScenarioSummary = {
  scenario_id: string;
  title: string;
  asset_id: string;
  asset_type: string;
  safety_grade: SafetyGrade;
  info_gap: string[];
};

export type SafetyOptimizeAsset = {
  scenario_id: string;
  asset_id: string;
  asset_type: string;
  safety_grade: SafetyGrade;
  asset_scope?: string;
  cp_status: "single" | "top2" | "uncertain" | null;
  predicted_class: string | null;
  candidate_set: string[];
  task_type: string;
  inspection_reason: string;
  recommended_action: string;
  assumed_inspection_minutes: number | null;
  time_provenance: "assumed" | null;
  in_inspection_plan: boolean;
  in_urgent_review: boolean;
  in_diagnostic_review: boolean;
  in_needs_review: boolean;
  counts_toward_plan_minutes: boolean;
  reason: string;
};

export type SafetyOptimizeResult = {
  optimization_mode: "safety_inspection";
  available_minutes: number;
  remaining_minutes: number;
  total_assumed_inspection_minutes: number;
  total_assumed_repair_minutes?: number;
  selected_count_by_safety_grade: { A: number; B: number; C: number };
  selected_assets: SafetyOptimizeAsset[];
  excluded_assets: SafetyOptimizeAsset[];
  urgent_review: SafetyOptimizeAsset[];
  diagnostic_review: SafetyOptimizeAsset[];
  needs_review: SafetyOptimizeAsset[];
  assumptions: string[];
  provenance: {
    inspection_minutes?: string;
    repair_minutes?: string;
    diagnostic_review?: string;
    objective?: string;
  };
};
