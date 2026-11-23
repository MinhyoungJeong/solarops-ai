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
