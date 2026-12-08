import { pairGuide } from "@/lib/asset-detail-copy";
import { displayAssetId } from "@/lib/site-layout";
import type { InspectionWorklist, WorklistItem } from "@/lib/types";

export const PLAN_ASSIGNEE = "Arim Hyun";

export type UrgentResponse = "needed" | "handed_off" | "recorded";
export type SessionFocus = "all" | "urgent" | "panels";
export type ManageFilter = "all" | "completed" | "incomplete" | "followup";
export type ExecutionStage = "accepted" | "safety" | "panel" | "recording" | "completed";

export type PlanInstruction = {
  request_note: string;
  extra_check: boolean;
  manager_note: string;
  assignee?: string;
  task_type?: "" | "safety_response" | "panel_inspection" | "diagnostic_review";
  selection_reason?: string;
};

export type PlanStage = { id: string; status: string };

export type GeneratedPlan = {
  stages: PlanStage[];
  session: InspectionSession;
  tasks: Array<{ scenario_id: string; execution_index: number; task_type: string; phase: number; queue: string }>;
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
  planning_mode?: "manual" | "ai";
  selected_ids: string[];
  execution_order?: string[];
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
  return { request_note: "", extra_check: false, manager_note: "", assignee: "", task_type: "", selection_reason: "" };
}

const RESUME_KEY = "solarops.resume";

export function rememberResume(sessionId: string, screen: "plan" | "track", autostart = false) {
  sessionStorage.setItem(RESUME_KEY, JSON.stringify({ sessionId, screen, autostart }));
}

export function peekResume(): { sessionId: string; screen: "plan" | "track"; autostart: boolean } | null {
  const raw = sessionStorage.getItem(RESUME_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { sessionId?: string; screen?: string; autostart?: boolean };
    if (!parsed.sessionId || (parsed.screen !== "plan" && parsed.screen !== "track")) return null;
    return { sessionId: parsed.sessionId, screen: parsed.screen, autostart: Boolean(parsed.autostart) };
  } catch {
    return null;
  }
}

export function clearResume() {
  sessionStorage.removeItem(RESUME_KEY);
}

const PRIORITY_RANK: Record<string, number> = { High: 0, Medium: 1, Low: 2, "N/A": 3 };

export function normalizeFocus(value: string | null | undefined): SessionFocus {
  if (value === "urgent" || value === "panels" || value === "all") return value;
  if (value === "review") return "panels";
  return "all";
}

export function selectableAssets(result: InspectionWorklist): WorklistItem[] {
  return [...result.urgent, ...result.inspection, ...result.review];
}

export function browseAssets(result: InspectionWorklist, focus: SessionFocus): WorklistItem[] {
  if (focus === "urgent") return [...result.urgent];
  if (focus === "panels") return [...result.inspection, ...result.review];
  return selectableAssets(result);
}

function riskKey(item: WorklistItem): Array<number | string> {
  if (item.queue === "urgent" || item.safety_grade === "A") return [0, item.asset_id, item.scenario_id];
  const grade = item.safety_grade === "B" ? 0 : item.safety_grade === "C" ? 1 : 9;
  const priority = PRIORITY_RANK[item.inspection_priority ?? ""] ?? 9;
  const loss = item.power_loss_ratio;
  return [1, grade, priority, loss == null ? 1 : 0, loss == null ? 0 : -loss, item.asset_id, item.scenario_id];
}

function compareRisk(left: WorklistItem, right: WorklistItem) {
  const a = riskKey(left);
  const b = riskKey(right);
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] < b[index]) return -1;
    if (a[index] > b[index]) return 1;
  }
  return 0;
}

export function defaultExecutionOrder(catalog: WorklistItem[], selectedIds: string[]) {
  const byId = new Map(catalog.map((item) => [item.scenario_id, item]));
  const known = selectedIds.filter((id) => byId.has(id));
  const unknown = selectedIds.filter((id) => !byId.has(id));
  known.sort((a, b) => compareRisk(byId.get(a) as WorklistItem, byId.get(b) as WorklistItem));
  return [...known, ...unknown];
}

export function reconcileExecutionOrder(catalog: WorklistItem[], previous: string[], selectedIds: string[]) {
  const selected = new Set(selectedIds);
  const kept = previous.filter((id) => selected.has(id));
  const keptSet = new Set(kept);
  const added = selectedIds.filter((id) => !keptSet.has(id));
  if (added.length === 0) return kept;
  const ideal = defaultExecutionOrder(catalog, [...kept, ...added]);
  const next = kept.slice();
  for (const id of added) {
    const idealIndex = ideal.indexOf(id);
    let insertAt = next.length;
    for (let index = 0; index < next.length; index += 1) {
      if (ideal.indexOf(next[index]) > idealIndex) {
        insertAt = index;
        break;
      }
    }
    next.splice(insertAt, 0, id);
  }
  return next;
}

export function resolveExecutionOrder(catalog: WorklistItem[], selectedIds: string[], stored?: string[] | null) {
  if (!stored || stored.length === 0) return selectedIds.slice();
  const selected = new Set(selectedIds);
  const sameSet = stored.length === selectedIds.length && new Set(stored).size === selectedIds.length && stored.every((id) => selected.has(id));
  return sameSet ? stored.slice() : defaultExecutionOrder(catalog, selectedIds);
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
  const findingFocus: SessionFocus = "panels";
  return [
    {
      id: "alarm",
      step: 1,
      focus: "all",
      scenarioId: circuit?.scenario_id ?? result.urgent[0]?.scenario_id ?? null,
      message: circuit
        ? `Checking circuit alarm ${assetName(circuit)}.`
        : "Checking site safety status.",
    },
    {
      id: "single",
      step: 2,
      focus: "panels",
      scenarioId: single?.scenario_id ?? null,
      message: single ? `Reviewing panel ${assetName(single)}.` : "No CP Single panel on this site.",
    },
    {
      id: "top2",
      step: 2,
      focus: "panels",
      scenarioId: paired?.scenario_id ?? null,
      message: paired ? `Reviewing panel ${assetName(paired)}.` : "No M3 Top-2 pair on this site.",
    },
    {
      id: "uncertain",
      step: 2,
      focus: "panels",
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
      focus: "all",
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
