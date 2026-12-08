import { pairGuide } from "@/lib/asset-detail-copy";
import { displayAssetId } from "@/lib/site-layout";
import type { InspectionWorklist, WorklistItem } from "@/lib/types";

export type UrgentResponse = "needed" | "handed_off" | "recorded";
export type SessionFocus = "inspection" | "review";
export type ManageFilter = "all" | "completed" | "incomplete" | "followup";
export type ExecutionStage = "accepted" | "safety" | "panel" | "recording" | "completed";

export type PlanInstruction = {
  request_note: string;
  extra_check: boolean;
  manager_note: string;
};

export type FindingDraft = {
  user_class: string;
  needs_follow_up: boolean;
  note: string;
  follow_up_needed: boolean;
  class_saved: boolean;
  status_saved: boolean;
};

export type SessionWeather = {
  condition: string;
  period: string;
  temperature_c: number | null;
  humidity: number | null;
  wind_ms: number | null;
  rainfall_mm: number | null;
};

export type InspectionSession = {
  session_id: string;
  site_id: string;
  scenario_ids: string[];
  started_at: string;
  updated_at: string;
  submitted_at: string | null;
  status: "active" | "planned" | "submitted";
  step: 1 | 2 | 3 | 4;
  asset_index: number;
  review_index: number;
  focus: SessionFocus;
  return_to_review: boolean;
  urgent_responses: Record<string, UrgentResponse>;
  drafts: Record<string, FindingDraft>;
  weather: SessionWeather | null;
  selected_ids: string[];
  plan_assignee: string;
  instructions: Record<string, PlanInstruction>;
};

export type ExecutionEvent = {
  at: string;
  kind: string;
  message: string;
};

export type FieldExecution = {
  session_id: string;
  scenario_id: string;
  stage: ExecutionStage;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string;
  delay_minutes: number | null;
  delay_reason: string;
  findings_note: string;
  action_taken: string;
  field_follow_up: boolean;
  report_registered_at: string | null;
  events: ExecutionEvent[];
  virtual_class?: string;
};

export type FollowUpTask = {
  task_id: string;
  session_id: string;
  scenario_id: string;
  report_id: string;
  title: string;
  detail: string;
  assignee: string;
  due_at: string | null;
  status: "todo" | "in_progress" | "done" | "cancelled";
  result_note: string;
};

export function emptyInstruction(): PlanInstruction {
  return { request_note: "", extra_check: false, manager_note: "" };
}

export function isPlanned(status: InspectionSession["status"]) {
  return status === "planned" || status === "submitted";
}

export type DemoBeat = {
  id: string;
  step: 1 | 2 | 3 | 4 | "manage";
  focus: SessionFocus;
  scenarioId: string | null;
  message: string;
  filter?: ManageFilter;
  simulateClass?: string;
  simulateDone?: boolean;
};

const CACHE_PREFIX = "solarops-inspection-session:";

export function emptyDraft(): FindingDraft {
  return {
    user_class: "",
    needs_follow_up: false,
    note: "",
    follow_up_needed: false,
    class_saved: false,
    status_saved: false,
  };
}

export function cacheSession(session: InspectionSession) {
  sessionStorage.setItem(CACHE_PREFIX + session.session_id, JSON.stringify(session));
}

export function newerCache(session: InspectionSession): InspectionSession {
  const raw = sessionStorage.getItem(CACHE_PREFIX + session.session_id);
  if (!raw) return session;
  try {
    const cached = JSON.parse(raw) as InspectionSession;
    if (
      cached.session_id === session.session_id &&
      cached.status === "active" &&
      cached.updated_at > session.updated_at
    ) {
      return cached;
    }
  } catch {
    return session;
  }
  return session;
}

export function touchSession(session: InspectionSession, patch: Partial<InspectionSession>): InspectionSession {
  return { ...session, ...patch, updated_at: new Date().toISOString() };
}

function assetName(asset: WorklistItem | null) {
  return asset ? displayAssetId(asset.asset_id) : "";
}

export function buildDemoScript(result: InspectionWorklist): DemoBeat[] {
  const panels = [...result.inspection, ...result.review];
  const circuit = result.urgent.find((item) => item.asset_type === "circuit") ?? null;
  const single = panels.find((item) => item.cp_status === "single") ?? null;
  const paired = panels.find((item) => item.cp_status === "top2" && pairGuide(item)) ?? null;
  const uncertain = panels.find((item) => item.cp_status === "uncertain") ?? null;
  const findingTarget = paired ?? single;
  const findingFocus: SessionFocus = findingTarget?.queue === "review" ? "review" : "inspection";
  return [
    {
      id: "alarm",
      step: 1,
      focus: "inspection",
      scenarioId: circuit?.scenario_id ?? result.urgent[0]?.scenario_id ?? null,
      message: circuit
        ? `Checking circuit alarm ${assetName(circuit)}.`
        : "Checking site safety status.",
    },
    {
      id: "single",
      step: 2,
      focus: single?.queue === "review" ? "review" : "inspection",
      scenarioId: single?.scenario_id ?? null,
      message: single ? `Reviewing panel ${assetName(single)}.` : "No CP Single panel on this site.",
    },
    {
      id: "top2",
      step: 2,
      focus: paired?.queue === "review" ? "review" : "inspection",
      scenarioId: paired?.scenario_id ?? null,
      message: paired ? `Reviewing panel ${assetName(paired)}.` : "No M3 Top-2 pair on this site.",
    },
    {
      id: "uncertain",
      step: 2,
      focus: uncertain?.queue === "review" ? "review" : "inspection",
      scenarioId: uncertain?.scenario_id ?? null,
      message: uncertain ? `Reviewing panel ${assetName(uncertain)}.` : "No CP Uncertain panel on this site.",
    },
    {
      id: "finding",
      step: 3,
      focus: findingFocus,
      scenarioId: findingTarget?.scenario_id ?? null,
      simulateClass: findingTarget?.candidate_set[0] ?? findingTarget?.predicted_class ?? undefined,
      message: findingTarget
        ? `Recording field findings for ${assetName(findingTarget)}.`
        : "Recording field findings.",
    },
    {
      id: "review",
      step: 4,
      focus: "inspection",
      scenarioId: null,
      message: "Reviewing inspection records.",
    },
    {
      id: "submitted",
      step: "manage",
      focus: findingFocus,
      scenarioId: findingTarget?.scenario_id ?? null,
      simulateDone: true,
      filter: "all",
      message: "Inspection session completed.",
    },
    {
      id: "completed",
      step: "manage",
      focus: findingFocus,
      scenarioId: findingTarget?.scenario_id ?? null,
      simulateDone: true,
      filter: "completed",
      message: "Inspection session completed.",
    },
    {
      id: "incomplete",
      step: "manage",
      focus: findingFocus,
      scenarioId: null,
      filter: "incomplete",
      message: "Inspection session completed.",
    },
  ];
}
