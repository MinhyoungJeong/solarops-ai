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
  expected_kw?: number;
  simulated_observed_kw?: number;
  estimated_deviation_pct?: number;
  is_simulated: boolean;
  priority?: Priority;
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

export type SafetyGrade = "A" | "B" | "C" | null;
export type CpStatus = "single" | "top2" | "uncertain" | null;
export type InspectionQueue = "urgent" | "inspection" | "review" | "excluded";
export type WorkStatus = "todo" | "in_progress" | "done" | "cancelled";
export type InspectionPriority = "High" | "Medium" | "Low" | "N/A";

export type SafetyScenarioSummary = {
  scenario_id: string;
  title: string;
  asset_id: string;
  asset_type: string;
  safety_grade: SafetyGrade;
  info_gap: string[];
};

export type WorklistReference = {
  name?: string;
  publisher?: string;
  report_number?: string;
  url?: string;
  pages?: string;
  note?: string;
};

export type FieldConfirmation = {
  scenario_id: string;
  status: "field_verified";
  user_class: string;
  confirmed_at: string;
  updated_at: string;
  mismatch: boolean;
  updated_action: string;
  ai_predicted_class: string | null;
  ai_top1_prob: number | null;
  ai_candidate_set: string[];
  ai_cp_status: CpStatus;
};

export type Provenance = "measured" | "lab_label" | "virtual_bind" | "simulated" | string;

export type WorklistChannel = {
  status: string;
  provenance: Provenance;
};

export type WorklistThermal = {
  predicted_class: string;
  candidate_set: string[];
  uncertainty_status: Exclude<CpStatus, null>;
  model_name?: string;
  model_version?: string;
  top1_prob?: number | null;
  message?: string;
  provenance?: Provenance;
};

export type WorklistElectrical = {
  pattern: string;
  provenance: Provenance;
  label_text?: string | null;
  current_clipped?: boolean;
  negative_power?: boolean;
};

export type WorklistArc = {
  status: string;
  provenance: Provenance;
  window_id?: string | null;
  target?: number | null;
  scope?: string;
};

export type WorklistInspection = {
  target_asset_id: string;
  asset_type: string;
  method: string;
  reason: string;
};

export type WorklistSnapshot = {
  asset_type?: string;
  thermal: WorklistThermal | null;
  electrical: WorklistElectrical | null;
  arc: WorklistArc | null;
  insulation: WorklistChannel | null;
  ground: WorklistChannel | null;
  binding_provenance?: Provenance;
  related_assets?: { asset_id: string; relation: string; provenance: Provenance }[];
};

export type WorklistAssessment = {
  safety_grade: SafetyGrade;
  info_gap?: string[];
  rationale?: string[];
  recommended_inspections?: WorklistInspection[];
};

export type WorklistItem = {
  scenario_id: string;
  asset_id: string;
  asset_type: string;
  safety_grade: SafetyGrade;
  cp_status: CpStatus;
  predicted_class: string | null;
  candidate_set: string[];
  top1_prob: number | null;
  inspection_priority: InspectionPriority | null;
  priority_status: string;
  recommended_action: string;
  rank: number | null;
  queue: InspectionQueue;
  queue_reason: string;
  power_loss_ratio: number | null;
  virtual_bind: boolean;
  binding_provenance?: Provenance;
  thermal_image_url: string | null;
  in_needs_review: boolean;
  why: string[];
  references: WorklistReference[];
  field_confirmation: FieldConfirmation | null;
  work_status: WorkStatus;
  input?: WorklistSnapshot;
  assessment?: WorklistAssessment;
};

export type WorklistSummary = {
  total: number;
  urgent: number;
  inspection: number;
  review: number;
  excluded: number;
};

export type InspectionWorklist = {
  summary: WorklistSummary;
  urgent: WorklistItem[];
  inspection: WorklistItem[];
  review: WorklistItem[];
  excluded: WorklistItem[];
  policy: string;
  policy_version: string;
  scenario_ids: string[];
  sampled: boolean;
  seed: number | null;
};
