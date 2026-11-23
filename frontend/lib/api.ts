import type {
  AgentReply,
  OptimizeResult,
  Panel,
  PanelDetail,
  SafetyOptimizeResult,
  SafetyScenarioSummary,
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

export async function optimizeMaintenance(availableMinutes: number) {
  return apiFetch<OptimizeResult>("/api/optimize", {
    method: "POST",
    body: JSON.stringify({ available_minutes: availableMinutes }),
  });
}

export async function getSafetyScenarios() {
  const body = await apiFetch<{ scenarios: SafetyScenarioSummary[] }>(
    "/api/safety/scenarios",
  );
  return body.scenarios;
}

export async function optimizeSafetyInspection(
  availableMinutes: number,
  scenarioIds: string[],
) {
  return apiFetch<SafetyOptimizeResult>("/api/safety/optimize", {
    method: "POST",
    body: JSON.stringify({
      scenario_ids: scenarioIds,
      available_minutes: availableMinutes,
      optimization_mode: "safety_inspection",
    }),
  });
}

export async function queryAgent(question: string) {
  return apiFetch<AgentReply>("/api/agent/query", {
    method: "POST",
    body: JSON.stringify({ question }),
  });
}
