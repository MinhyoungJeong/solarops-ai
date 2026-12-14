import type { FieldExecution, FollowUpTask, GeneratedPlan, InspectionSession, SessionWeather } from "./inspection-session";
import type {
  AgentReply,
  FieldConfirmation,
  InspectionWorklist,
  WorkStatus,
  Panel,
  PanelDetail,
} from "./types";

export function getApiBaseUrl() {
  return process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    cache: "no-store",
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    throw new ApiError(response.status, `Request failed: ${path}`);
  }

  return response.json() as Promise<T>;
}

export async function getPanels() {
  return apiFetch<Panel[]>("/api/panels");
}

export async function getPanel(id: string) {
  try {
    return await apiFetch<PanelDetail>(`/api/panels/${id}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

export async function getInspectionWorklist(scenarioIds: string[]) {
  return apiFetch<InspectionWorklist>("/api/safety/worklist", {
    method: "POST",
    body: JSON.stringify({ scenario_ids: scenarioIds }),
  });
}

export async function saveFieldConfirmation(scenarioId: string, userClass: string) {
  return apiFetch<FieldConfirmation>(`/api/safety/confirmations/${scenarioId}`, {
    method: "PUT",
    body: JSON.stringify({ user_class: userClass }),
  });
}

export async function resetFieldConfirmation(scenarioId: string) {
  return apiFetch<{ confirmation: null }>(`/api/safety/confirmations/${scenarioId}`, {
    method: "DELETE",
  });
}

export async function saveWorkStatus(scenarioId: string, workStatus: WorkStatus) {
  return apiFetch<{ scenario_id: string; work_status: WorkStatus }>(
    `/api/safety/work-status/${scenarioId}`,
    {
      method: "PUT",
      body: JSON.stringify({ work_status: workStatus }),
    },
  );
}

export async function createInspectionSession(siteId: string, scenarioIds: string[], weather: SessionWeather | null) {
  return apiFetch<InspectionSession>("/api/safety/inspection-sessions", {
    method: "POST",
    body: JSON.stringify({ site_id: siteId, scenario_ids: scenarioIds, weather }),
  });
}

export async function listInspectionSessions(siteId: string, status?: InspectionSession["status"]) {
  const query = status ? `&status=${encodeURIComponent(status)}` : "";
  return apiFetch<{ sessions: InspectionSession[] }>(
    `/api/safety/inspection-sessions?site_id=${encodeURIComponent(siteId)}${query}`,
  );
}

export async function getInspectionSession(sessionId: string) {
  return apiFetch<InspectionSession>(`/api/safety/inspection-sessions/${sessionId}`);
}

export async function saveInspectionSession(session: InspectionSession) {
  return apiFetch<InspectionSession>(`/api/safety/inspection-sessions/${session.session_id}`, {
    method: "PUT",
    body: JSON.stringify({
      step: session.step,
      asset_index: session.asset_index,
      review_index: session.review_index,
      focus: session.focus,
      return_to_review: session.return_to_review,
      urgent_responses: session.urgent_responses,
      drafts: session.drafts,
      weather: session.weather,
      selected_ids: session.selected_ids,
      execution_order: session.execution_order ?? [],
      plan_assignee: session.plan_assignee,
      instructions: session.instructions,
    }),
  });
}

export type StoredReport = {
  report_id: string;
  session_id: string;
  scenario_id: string;
  site_id: string;
  plan_assignee: string;
  stage: string;
  started_at: string | null;
  completed_at: string | null;
  report_registered_at: string | null;
  delay_minutes: number | null;
  delay_reason: string;
  findings_note: string;
  action_taken: string;
  field_follow_up: boolean;
};

export async function listReports(siteId?: string) {
  const query = siteId ? `?site_id=${encodeURIComponent(siteId)}` : "";
  return apiFetch<{ reports: StoredReport[] }>(`/api/safety/reports${query}`);
}

export async function resetDemoOutcomes() {
  return apiFetch<{
    work_status: number;
    field_confirmations: number;
    field_executions: number;
    follow_up_tasks: number;
  }>("/api/safety/demo-reset", { method: "POST" });
}

export async function listFieldExecution(sessionId: string) {
  return apiFetch<{ records: FieldExecution[] }>(
    `/api/safety/field-execution?session_id=${encodeURIComponent(sessionId)}`,
  );
}

export async function saveFieldExecution(sessionId: string, scenarioId: string, body: Partial<FieldExecution> & { stage: FieldExecution["stage"]; register_report?: boolean }) {
  return apiFetch<FieldExecution>(`/api/safety/field-execution/${sessionId}/${scenarioId}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export async function listFollowUps(sessionId: string) {
  return apiFetch<{ tasks: FollowUpTask[] }>(`/api/safety/follow-ups?session_id=${encodeURIComponent(sessionId)}`);
}

export async function createFollowUp(body: { session_id: string; scenario_id: string; title: string; detail?: string; assignee?: string; due_at?: string | null }) {
  return apiFetch<FollowUpTask>("/api/safety/follow-ups", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function updateFollowUp(taskId: string, body: Partial<Pick<FollowUpTask, "status" | "result_note" | "assignee" | "due_at" | "detail">>) {
  return apiFetch<FollowUpTask>(`/api/safety/follow-ups/${taskId}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export async function generateInspectionPlan(siteId: string, scenarioIds: string[]) {
  return apiFetch<GeneratedPlan>("/api/safety/inspection-plans/generate", {
    method: "POST",
    body: JSON.stringify({ site_id: siteId, scenario_ids: scenarioIds }),
  });
}

export async function createFollowUpDraft(sourceSessionId: string, scenarioIds: string[]) {
  return apiFetch<InspectionSession>("/api/safety/inspection-plans/follow-up", {
    method: "POST",
    body: JSON.stringify({ source_session_id: sourceSessionId, scenario_ids: scenarioIds }),
  });
}

export async function submitInspectionSession(sessionId: string) {
  return apiFetch<InspectionSession>(`/api/safety/inspection-sessions/${sessionId}/submit`, {
    method: "POST",
  });
}

export async function queryAgent(question: string) {
  return apiFetch<AgentReply>("/api/agent/query", {
    method: "POST",
    body: JSON.stringify({ question }),
  });
}
