"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ThermalPreview } from "@/components/ThermalPreview";
import { AnomalyTypeBadge, InspectionPriorityBadge, SafetyStatusBadge } from "@/components/ops/WorklistBadges";
import {
  createFollowUp,
  listFieldExecution,
  listFollowUps,
  saveFieldConfirmation,
  saveFieldExecution,
  saveWorkStatus,
  updateFollowUp,
  getInspectionSession,
} from "@/lib/api";
import { overviewActionLine } from "@/lib/asset-detail-copy";
import { formatConfidence } from "@/lib/format";
import {
  emptyInstruction,
  type ExecutionStage,
  type FieldExecution,
  type FollowUpTask,
  type InspectionSession,
  type PlanInstruction,
} from "@/lib/inspection-session";
import { formatStamp, useI18n } from "@/lib/i18n";
import type { CopyFn } from "@/lib/i18n-dict";
import { cpLabel } from "@/lib/ops-labels";
import { displayAssetId } from "@/lib/site-layout";
import type { InspectionWorklist, WorkStatus, WorklistItem } from "@/lib/types";

const STAGES: ExecutionStage[] = ["accepted", "safety", "panel", "recording", "completed"];
const STAGE_KEYS = ["track.stage.accepted", "track.stage.safety", "track.stage.panel", "track.stage.recording", "track.stage.completed"];
function stageLabel(stage: ExecutionStage, t: CopyFn) {
  return t(`track.status.${stage}`);
}

type FilterName = "all" | "completed" | "incomplete" | "followup";

type Beat = {
  stage: ExecutionStage;
  scenarioId: string | null;
  message: string;
  delayMinutes?: number;
  delayReason?: string;
  findings?: string;
  action?: string;
  userClass?: string;
  followUp?: boolean;
  report?: boolean;
  openReport?: boolean;
  holdFilter?: boolean;
};

function catalogOf(result: InspectionWorklist): WorklistItem[] {
  return [...result.urgent, ...result.inspection, ...result.review, ...result.excluded];
}

function buildScript(result: InspectionWorklist, selectedIds?: string[]): Beat[] {
  if (selectedIds && selectedIds.length > 0) {
    const panels = selectedIds
      .map((id) => catalogOf(result).find((item) => item.scenario_id === id))
      .filter((item): item is WorklistItem => Boolean(item && item.asset_type !== "circuit"));
    if (panels.length > 0) return buildPanelScript(result, panels);
  }
  return buildPanelScript(result, [result.inspection[0] ?? result.review[0]].filter((item): item is WorklistItem => Boolean(item)));
}

function buildPanelScript(result: InspectionWorklist, panels: WorklistItem[]): Beat[] {
  const circuit = result.urgent.find((item) => item.asset_type === "circuit") ?? null;
  if (panels.length === 0) {
    return [
      { stage: "accepted", scenarioId: null, message: "담당자가 점검 업무를 접수했습니다." },
      { stage: "safety", scenarioId: circuit?.scenario_id ?? null, message: circuit ? "담당자가 회로 안전 상태를 확인하고 있습니다." : "이 사이트에 안전 확인 대상이 없습니다." },
      { stage: "panel", scenarioId: null, message: "이 사이트에 패널 점검 대상이 없습니다." },
      { stage: "recording", scenarioId: null, message: "점검 결과를 기록하고 있습니다." },
      { stage: "completed", scenarioId: null, message: "담당자가 점검을 완료했습니다." },
    ];
  }
  const beats: Beat[] = [];
  panels.forEach((panel, index) => {
    const name = displayAssetId(panel.asset_id);
    const action = overviewActionLine(panel) || panel.recommended_action;
    const userClass = panel.candidate_set[0] ?? panel.predicted_class ?? "";
    const last = index === panels.length - 1;
    beats.push({ stage: "accepted", scenarioId: panel.scenario_id, message: "담당자가 점검 업무를 접수했습니다." });
    if (index === 0) {
      beats.push({
        stage: "safety",
        scenarioId: circuit?.scenario_id ?? panel.scenario_id,
        message: circuit ? "담당자가 회로 안전 상태를 확인하고 있습니다." : `담당자가 ${name} 안전 상태를 확인하고 있습니다.`,
      });
    }
    beats.push({ stage: "panel", scenarioId: panel.scenario_id, message: `${name} 패널의 점검을 시작했습니다.` });
    beats.push({ stage: "panel", scenarioId: panel.scenario_id, message: action ? `현재 ${action}` : "패널 점검을 진행하고 있습니다." });
    if (index === 0) {
      beats.push({
        stage: "panel",
        scenarioId: panel.scenario_id,
        message: "추가 검사로 예상보다 30분 더 소요될 예정입니다.",
        delayMinutes: 30,
        delayReason: "추가 검사",
      });
    }
    beats.push({
      stage: "recording",
      scenarioId: panel.scenario_id,
      message: `담당자가 ${name} 패널의 점검 결과를 기록하고 있습니다.`,
      findings: "가상 현장 기록",
      action: action || "가상 조치",
      userClass,
      followUp: true,
    });
    beats.push({ stage: "completed", scenarioId: panel.scenario_id, message: `담당자가 ${name} 패널의 점검을 완료했습니다.` });
    beats.push({ stage: "completed", scenarioId: panel.scenario_id, message: "점검 보고서가 등록되었습니다.", report: true, openReport: last });
    beats.push({
      stage: "completed",
      scenarioId: panel.scenario_id,
      message: "추가 확인이 필요한 후속 업무가 등록되었습니다.",
      report: true,
      openReport: last,
      followUp: true,
      holdFilter: !last,
    });
  });
  return beats;
}

function blankExecution(sessionId: string, scenarioId: string): FieldExecution {
  return {
    session_id: sessionId,
    scenario_id: scenarioId,
    stage: "accepted",
    started_at: null,
    completed_at: null,
    updated_at: new Date().toISOString(),
    delay_minutes: null,
    delay_reason: "",
    findings_note: "",
    action_taken: "",
    field_follow_up: false,
    report_registered_at: null,
    events: [],
  };
}

export function useTrackingModel({
  enabled,
  mode,
  plan,
  result,
  siteName,
}: {
  enabled: boolean;
  mode: "live" | "demo";
  plan: InspectionSession | null;
  result: InspectionWorklist | null;
  siteName: string;
}) {
  const demo = mode === "demo";
  const script = useMemo(() => (result ? buildScript(result, demo ? undefined : plan?.selected_ids) : []), [result, demo, plan?.selected_ids]);
  const [session, setSession] = useState<InspectionSession | null>(plan);
  const [records, setRecords] = useState<FieldExecution[]>([]);
  const [tasks, setTasks] = useState<FollowUpTask[]>([]);
  const [beat, setBeat] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [speed, setSpeed] = useState(4000);
  const [message, setMessage] = useState(demo ? "" : "점검 계획이 제출되었습니다. 담당자 접수를 기다립니다.");
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterName>("all");
  const [reportId, setReportId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSession(plan);
  }, [plan]);

  useEffect(() => {
    if (!enabled || !demo) return;
    setPlaying(true);
    setBeat(-1);
    setRecords([]);
    setTasks([]);
    setCurrentId(null);
    setReportId(null);
    setFilter("all");
    setMessage("");
  }, [enabled, demo]);

  const playback = demo || simulating;
  const playbackRef = useRef(playback);
  playbackRef.current = playback;

  useEffect(() => {
    if (!enabled || playback || !plan) return;
    let stop = false;
    const load = async () => {
      try {
        const [next, execution, follow] = await Promise.all([
          getInspectionSession(plan.session_id),
          listFieldExecution(plan.session_id),
          listFollowUps(plan.session_id),
        ]);
        if (stop || playbackRef.current) return;
        setSession(next);
        setRecords(execution.records);
        setTasks(follow.tasks);
        const open = execution.records.filter((item) => item.stage !== "completed").sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
        const current = open[0] ?? execution.records[execution.records.length - 1] ?? null;
        setCurrentId(current?.scenario_id ?? null);
        setMessage(current?.events[current.events.length - 1]?.message ?? "점검 계획이 제출되었습니다. 담당자 접수를 기다립니다.");
      } catch {
        if (!stop) setError("점검 진행을 불러오지 못했습니다.");
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 2000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [enabled, playback, plan]);

  function applyBeat(index: number) {
    const item = script[index];
    if (!item) return;
    setBeat(index);
    setMessage(item.message);
    if (!item.scenarioId) return;
    const scenarioId = item.scenarioId;
    setCurrentId(scenarioId);
    const now = new Date().toISOString();
    setRecords((current) => {
      const existing = current.find((row) => row.scenario_id === scenarioId) ?? blankExecution("demo", scenarioId);
      const started = existing.started_at ?? (item.stage === "accepted" ? null : now);
      const next: FieldExecution = {
        ...existing,
        stage: item.stage,
        started_at: started,
        completed_at: item.stage === "completed" ? existing.completed_at ?? now : null,
        updated_at: now,
        delay_minutes: item.delayMinutes ?? existing.delay_minutes,
        delay_reason: item.delayReason ?? existing.delay_reason,
        findings_note: item.findings ?? existing.findings_note,
        action_taken: item.action ?? existing.action_taken,
        field_follow_up: item.followUp || existing.field_follow_up,
        report_registered_at: item.report ? existing.report_registered_at ?? now : existing.report_registered_at,
        virtual_class: item.userClass ?? existing.virtual_class,
        events: [...existing.events, { at: now, kind: item.report ? "report" : item.delayMinutes ? "delay" : item.stage, message: item.message }],
      };
      return [...current.filter((row) => row.scenario_id !== scenarioId), next];
    });
    if (item.openReport) setReportId(scenarioId);
    if (item.followUp && item.report) {
      setTasks((current) => {
        if (current.some((task) => task.scenario_id === scenarioId)) return current;
        return [
          ...current,
          {
            task_id: `demo-${scenarioId}`,
            session_id: "demo",
            scenario_id: scenarioId,
            report_id: `rpt_demo_${scenarioId}`,
            title: "Further inspection",
            detail: "Simulated follow-up",
            assignee: "Demo technician (virtual)",
            due_at: null,
            status: "todo",
            result_note: "",
          },
        ];
      });
      if (!item.holdFilter) setFilter("followup");
    }
  }

  useEffect(() => {
    if (!enabled || !playback || !playing) return;
    if (beat < 0) {
      applyBeat(0);
      return;
    }
    if (beat >= script.length - 1) {
      const timer = window.setTimeout(() => setPlaying(false), speed);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => applyBeat(beat + 1), speed);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, playback, playing, beat, speed, script.length]);

  const catalog = result ? [...result.urgent, ...result.inspection, ...result.review, ...result.excluded] : [];
  const selectedIds = demo
    ? Array.from(new Set(script.map((item) => item.scenarioId).filter((id): id is string => Boolean(id))))
    : session?.selected_ids ?? [];
  const rows = selectedIds.map((id) => catalog.find((item) => item.scenario_id === id)).filter((item): item is WorklistItem => Boolean(item));
  const executionFor = (id: string) => records.find((item) => item.scenario_id === id) ?? null;
  const visible = rows.filter((item) => {
    const execution = executionFor(item.scenario_id);
    const task = tasks.some((entry) => entry.scenario_id === item.scenario_id);
    if (filter === "completed") return execution?.stage === "completed";
    if (filter === "incomplete") return execution?.stage !== "completed";
    if (filter === "followup") return Boolean(execution?.field_follow_up || task);
    return true;
  });
  const current = (currentId ? executionFor(currentId) : null) ?? records[records.length - 1] ?? null;
  const currentAsset = current ? catalog.find((item) => item.scenario_id === current.scenario_id) ?? null : null;
  const activity = records
    .flatMap((item) => {
      const asset = catalog.find((entry) => entry.scenario_id === item.scenario_id);
      const assetId = displayAssetId(asset?.asset_id ?? item.scenario_id);
      return item.events.map((event) => ({
        ...event,
        assetId,
        scenarioId: item.scenario_id,
        delayMinutes: item.delay_minutes,
      }));
    })
    .sort((a, b) => (a.at < b.at ? -1 : 1));
  const instruction = (id: string): PlanInstruction => session?.instructions?.[id] ?? emptyInstruction();

  async function saveResult(scenarioId: string, body: { stage: ExecutionStage; delay_minutes: number | null; delay_reason: string; findings_note: string; action_taken: string; field_follow_up: boolean; register_report: boolean; user_class: string; work_status: WorkStatus | null }) {
    if (playback || !session) return;
    const saved = await saveFieldExecution(session.session_id, scenarioId, body);
    if (body.user_class.trim()) await saveFieldConfirmation(scenarioId, body.user_class.trim());
    if (body.work_status) await saveWorkStatus(scenarioId, body.work_status);
    setRecords((currentRows) => [...currentRows.filter((item) => item.scenario_id !== scenarioId), saved]);
    setCurrentId(scenarioId);
    setMessage(saved.events[saved.events.length - 1]?.message ?? message);
    setEditingId(null);
  }

  async function addFollowUp(scenarioId: string, title: string, assignee: string, due: string) {
    if (playback) return;
    if (!session) return;
    const created = await createFollowUp({ session_id: session.session_id, scenario_id: scenarioId, title, assignee, due_at: due || null });
    setTasks((currentTasks) => [created, ...currentTasks.filter((item) => item.task_id !== created.task_id)]);
  }

  async function setTaskStatus(task: FollowUpTask, status: FollowUpTask["status"]) {
    if (playback) {
      setTasks((currentTasks) => currentTasks.map((item) => (item.task_id === task.task_id ? { ...item, status } : item)));
      return;
    }
    const updated = await updateFollowUp(task.task_id, { status });
    setTasks((currentTasks) => currentTasks.map((item) => (item.task_id === task.task_id ? updated : item)));
  }

  return {
    demo,
    simulating,
    playback,
    canSimulate: !demo && (session?.selected_ids.length ?? 0) > 0,
    siteName,
    session,
    assignee: playback ? "Demo technician (virtual)" : session?.plan_assignee || "—",
    message,
    current,
    currentAsset,
    focusId: currentAsset?.scenario_id ?? null,
    inspectionMode:
      currentAsset && currentAsset.asset_type !== "circuit" && current && (current.stage === "accepted" || current.stage === "panel" || current.stage === "recording")
        ? current.stage
        : null,
    activePanelId:
      currentAsset && currentAsset.asset_type !== "circuit" && current && (current.stage === "accepted" || current.stage === "panel" || current.stage === "recording")
        ? currentAsset.scenario_id
        : null,
    motionPaused: playback && !playing,
    rows: visible,
    allRows: rows,
    executionFor,
    instruction,
    tasks,
    activity,
    filter,
    setFilter,
    reportId,
    setReportId,
    editingId,
    setEditingId,
    error,
    playing,
    setPlaying,
    speed,
    setSpeed,
    startSimulation() {
      playbackRef.current = true;
      setSimulating(true);
      setPlaying(false);
      setBeat(-1);
      setRecords([]);
      setTasks([]);
      setCurrentId(null);
      setReportId(null);
      setFilter("all");
      setEditingId(null);
      setPlaying(true);
    },
    stopSimulation() {
      playbackRef.current = false;
      setSimulating(false);
      setPlaying(false);
      setBeat(-1);
      setRecords([]);
      setTasks([]);
      setCurrentId(null);
      setReportId(null);
      setFilter("all");
      setEditingId(null);
      setMessage("점검 계획이 제출되었습니다. 담당자 접수를 기다립니다.");
    },
    restart() {
      setPlaying(false);
      setBeat(-1);
      setRecords([]);
      setTasks([]);
      setCurrentId(null);
      setReportId(null);
      setFilter("all");
      setPlaying(true);
    },
    saveResult,
    addFollowUp,
    setTaskStatus,
    urgentOpen: (result?.urgent.length ?? 0) > 0,
    counts: {
      total: rows.length,
      done: rows.filter((item) => executionFor(item.scenario_id)?.stage === "completed").length,
      active: rows.filter((item) => {
        const stage = executionFor(item.scenario_id)?.stage;
        return stage && stage !== "completed";
      }).length,
      waiting: rows.filter((item) => !executionFor(item.scenario_id)).length,
    },
  };
}

export type TrackingModel = ReturnType<typeof useTrackingModel>;

type StatusIcon = "clock" | "clipboard" | "shield" | "hammer" | "pen" | "check" | "list";

type Presented = { text: string; icon: StatusIcon; label: string };

function presentStatus(message: string, kind: string | undefined, assetId: string, delayMinutes: number | null, nextPanel: boolean, t: CopyFn): Presented {
  const parsed = message.match(/(\d+)\s*(?:분|minutes)/i);
  const minutes = delayMinutes ?? (parsed ? Number(parsed[1]) : null);
  const circuit = message.includes("회로") || /circuit safety/i.test(message);
  if (!message || /제출되었습니다|Awaiting technician acceptance/i.test(message)) {
    return { text: t("track.msg.waiting"), icon: "clock", label: t("track.label.waiting") };
  }
  if (message.includes("후속") || /follow-up task has been created/i.test(message)) {
    return { text: t("track.msg.follow"), icon: "list", label: t("track.label.follow") };
  }
  if (kind === "report" || message.includes("보고서") || /report is now available/i.test(message)) {
    return { text: t("track.msg.report"), icon: "check", label: t("track.label.report") };
  }
  if (kind === "delay" || message.includes("소요") || /Estimated delay|예상 지연/i.test(message)) {
    return { text: t("track.msg.delay", { minutes: minutes ?? 0 }), icon: "hammer", label: t("track.label.delay") };
  }
  if (message.includes("안전 확인 대상이 없습니다") || /no circuit safety check/i.test(message)) {
    return { text: t("track.msg.noCircuit"), icon: "shield", label: t("track.label.safety") };
  }
  if (message.includes("패널 점검 대상이 없습니다") || /no panel scheduled/i.test(message)) {
    return { text: t("track.msg.noPanel"), icon: "clipboard", label: t("track.label.panel") };
  }
  if (kind === "safety" || message.includes("회로 안전") || /circuit safety|safety conditions|안전 상태/i.test(message)) {
    return { text: circuit ? t("track.msg.safety") : t("track.msg.safetyGeneric"), icon: "shield", label: t("track.label.safety") };
  }
  if (kind === "recording" || message.includes("결과를 기록") || /recording inspection findings|점검 결과를 기록/i.test(message)) {
    return { text: t("track.msg.recording"), icon: "pen", label: t("track.label.recording") };
  }
  if (kind === "completed" || message.includes("점검을 완료") || message === "Inspection completed." || message.includes("점검이 완료")) {
    return { text: t("track.msg.completed"), icon: "check", label: t("track.label.completed") };
  }
  if (kind === "accepted" || message.includes("접수했습니다") || /accepted the inspection|next inspection task|다음 점검 업무/i.test(message)) {
    return nextPanel
      ? { text: t("track.msg.next"), icon: "clipboard", label: t("track.label.next") }
      : { text: t("track.msg.accepted"), icon: "clipboard", label: t("track.label.accepted") };
  }
  if ((kind === "panel" || message.includes("점검을 시작") || /has started/i.test(message)) && (message.includes("시작") || /has started/i.test(message))) {
    return { text: t("track.msg.started", { id: assetId }), icon: "hammer", label: t("track.label.panel") };
  }
  if (message.includes("다이오드") || /bypass diode/i.test(message)) {
    return { text: t("track.msg.diode"), icon: "hammer", label: t("track.label.panel") };
  }
  if (kind === "panel" || message.includes("점검")) {
    return { text: t("track.msg.inspecting", { id: assetId }), icon: "hammer", label: t("track.label.panel") };
  }
  return { text: message, icon: "clipboard", label: t("track.label.update") };
}

function viewStatus(model: TrackingModel, t: CopyFn): Presented {
  const assetId = model.currentAsset ? displayAssetId(model.currentAsset.asset_id) : "";
  const last = model.current?.events[model.current.events.length - 1];
  const nextPanel = Boolean(
    last?.kind === "accepted" &&
      model.allRows.some((row) => row.scenario_id !== model.current?.scenario_id && model.executionFor(row.scenario_id)?.stage === "completed"),
  );
  const presented = presentStatus(model.message, last?.kind, assetId, last?.kind === "delay" ? model.current?.delay_minutes ?? null : null, nextPanel, t);
  const finished = model.playback && !model.playing && model.counts.total > 0 && model.counts.done === model.counts.total && model.activity.length > 0;
  if (finished) return { text: t("track.msg.allDone"), icon: "check", label: t("track.label.completed") };
  return presented;
}

function activityCopy(event: TrackingModel["activity"][number], events: TrackingModel["activity"], t: CopyFn): Presented {
  const nextPanel = event.kind === "accepted" && events.some((other) => other.scenarioId !== event.scenarioId && other.kind === "completed" && other.at < event.at);
  return presentStatus(event.message, event.kind, event.assetId, event.kind === "delay" ? event.delayMinutes : null, nextPanel, t);
}

function StageIcon({ name, paused }: { name: StatusIcon; paused: boolean }) {
  const looping = name === "clock" || name === "shield" || name === "hammer" || name === "pen";
  return (
    <div
      data-status-icon={name}
      className={`grid h-10 w-10 shrink-0 place-items-center self-center rounded-2xl bg-ink/[0.06] text-ink ${looping ? "" : "inspection-check"} ${looping && paused ? "inspection-motion-paused" : ""}`}
    >
      {name === "clock" ? (
        <svg viewBox="0 0 24 24" className="inspection-clock h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v5l3 2" />
        </svg>
      ) : null}
      {name === "clipboard" ? (
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <rect x="6" y="4" width="12" height="16" rx="2" />
          <path d="M9 4.5h6M9 12l2 2 4-4" />
        </svg>
      ) : null}
      {name === "shield" ? (
        <svg viewBox="0 0 24 24" className="inspection-shield h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path d="M12 3l7 3v6c0 4.5-3 7-7 9-4-2-7-4.5-7-9V6l7-3z" />
        </svg>
      ) : null}
      {name === "hammer" ? (
        <svg viewBox="0 0 24 24" className="inspection-hammer h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path d="M4 19l6-6" />
          <path d="M9 14l7-7 3 3-7 7-3-3z" />
          <path d="M14 5l4 4" />
        </svg>
      ) : null}
      {name === "pen" ? (
        <svg viewBox="0 0 24 24" className="inspection-pen h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path d="M4 20l4-1 10-10-3-3L5 16l-1 4z" />
          <path d="M13 6l3 3" />
        </svg>
      ) : null}
      {name === "check" ? (
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <circle cx="12" cy="12" r="8" />
          <path d="M8.5 12.5l2.5 2.5 4.5-5" />
        </svg>
      ) : null}
      {name === "list" ? (
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <rect x="6" y="4" width="12" height="16" rx="2" />
          <path d="M9 4.5h6M9 10h6M9 14h6M9 18h4" />
        </svg>
      ) : null}
    </div>
  );
}

function barState(index: number, stage: ExecutionStage | null): "done" | "active" | "pending" {
  if (!stage) return "pending";
  if (stage === "completed") return "done";
  const current = STAGES.indexOf(stage);
  if (index < current) return "done";
  if (index === current) return "active";
  return "pending";
}

export function TrackingHeader({ model, onExit }: { model: TrackingModel; onExit: () => void }) {
  const { t } = useI18n();
  const stage = model.current?.stage ?? null;
  const delay = model.current && model.current.delay_minutes != null && model.current.stage !== "completed" ? model.current : null;
  const headline = viewStatus(model, t);
  return (
    <div
      data-tracking-view="live"
      data-demo-mode={model.demo ? "true" : "false"}
      data-plan-simulation={model.simulating ? "true" : "false"}
      data-tracking-stage={stage ?? "waiting"}
      data-active-panel={model.activePanelId ?? ""}
      data-inspection-mode={model.inspectionMode ?? ""}
      data-motion-paused={model.motionPaused ? "true" : "false"}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[28px] font-semibold leading-tight text-ink">{t("track.title")}</h2>
          <p className="mt-1 text-[22px] font-medium text-ink">{model.siteName}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {model.playback ? <span className="rounded-full bg-amber-100 px-3 py-1.5 text-[14px] text-amber-950">{t("track.simulated")}</span> : null}
          {model.canSimulate && !model.simulating ? (
            <button type="button" onClick={model.startSimulation} className="rounded-full bg-ink px-3 py-1.5 text-[14px] text-white">{t("track.start")}</button>
          ) : null}
          {model.playback ? (
            <>
              <button type="button" onClick={() => model.setPlaying(true)} disabled={model.playing} className={controlClass(!model.playing)}>{t("track.play")}</button>
              <button type="button" onClick={() => model.setPlaying(false)} disabled={!model.playing} className={controlClass(model.playing)}>{t("track.pause")}</button>
              <button type="button" onClick={() => model.setPlaying(true)} disabled={model.playing} className={controlClass(!model.playing)}>{t("track.resume")}</button>
              <button type="button" onClick={model.restart} className={controlClass(false)}>{t("track.restart")}</button>
              {model.simulating ? (
                <button type="button" onClick={model.stopSimulation} className={controlClass(false)}>{t("track.stop")}</button>
              ) : null}
              <label className="text-[14px] text-muted">
                {t("track.speed")}
                <select aria-label={t("track.speed")} value={model.speed} onChange={(event) => model.setSpeed(Number(event.target.value))} className="ml-1 rounded-full border border-black/10 bg-white px-2 py-1.5 text-[14px]">
                  <option value={2000}>2s</option>
                  <option value={4000}>4s</option>
                  <option value={8000}>8s</option>
                </select>
              </label>
            </>
          ) : null}
          <button type="button" onClick={onExit} className="rounded-full bg-white px-3 py-1.5 text-[14px] text-ink ring-1 ring-black/10">{t("track.back")}</button>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-4 gap-3 text-center">
        {[
          [t("track.all"), model.counts.total],
          [t("track.completedCount"), model.counts.done],
          [t("track.inProgress"), model.counts.active],
          [t("track.waitingCount"), model.counts.waiting],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-2xl bg-white px-3 py-2 shadow-sm shadow-black/[0.04]">
            <dt className="text-[15px] text-muted">{label}</dt>
            <dd className="mt-1 text-[32px] font-semibold leading-none tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex min-h-[5.25rem] items-center gap-3">
        <StageIcon key={`${headline.icon}:${headline.text}`} name={headline.icon} paused={model.motionPaused} />
        <LiveMessage text={headline.text} />
      </div>
      <ol className="mt-3 grid grid-cols-5 gap-3">
        {STAGE_KEYS.map((key, index) => {
          const label = t(key);
          const state = barState(index, stage);
          const pulsing = state === "active";
          return (
            <li key={label} className="min-w-0">
              <span data-state={state} className={`inspection-capsule ${pulsing && model.motionPaused ? "inspection-motion-paused" : ""}`} />
              <span className={`mt-2 block text-center text-[18px] font-semibold leading-5 ${state === "pending" ? "text-slate-600" : "text-ink"}`}>
                {state === "done" ? "✓ " : ""}
                {label}
              </span>
            </li>
          );
        })}
      </ol>
      {delay ? (
        <div className="inspection-delay-in mt-4 flex items-start gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-amber-950">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden className="mt-0.5 shrink-0">
            <circle cx="12" cy="12" r="8" />
            <path d="M12 8v5l3 2" />
          </svg>
          <div>
            <p className="text-[16px] font-medium">{t("track.delayTitle", { minutes: delay.delay_minutes ?? 0 })}</p>
            {delay.delay_reason ? <p className="mt-1 text-[15px]">{t("track.reason", { reason: delay.delay_reason })}</p> : null}
          </div>
        </div>
      ) : null}
      {model.urgentOpen ? <p className="mt-3 text-[15px] text-red-800">{t("track.alarm")}</p> : null}
      {model.error ? <p className="mt-3 text-[15px] text-red-800">{knownCopy(model.error, t)}</p> : null}
    </div>
  );
}

function controlClass(active: boolean) {
  return `rounded-full px-3 py-1.5 text-[14px] disabled:cursor-default disabled:opacity-40 ${active ? "bg-ink text-white" : "bg-white text-ink ring-1 ring-black/10"}`;
}

function LiveMessage({ text }: { text: string }) {
  const reduce = useRef(false);
  const [current, setCurrent] = useState(text);
  const [phase, setPhase] = useState<"shown" | "leave" | "enter">("shown");
  useEffect(() => {
    reduce.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);
  useEffect(() => {
    if (text === current) return;
    if (reduce.current) {
      setCurrent(text);
      setPhase("shown");
      return;
    }
    setPhase("leave");
    const leave = window.setTimeout(() => {
      setCurrent(text);
      setPhase("enter");
    }, 200);
    return () => window.clearTimeout(leave);
  }, [text, current]);
  useEffect(() => {
    if (phase !== "enter") return;
    const enter = window.setTimeout(() => setPhase("shown"), 520);
    return () => window.clearTimeout(enter);
  }, [phase, current]);
  return (
    <p className="inspection-message m-0 flex-1 self-center p-0 text-[30px] font-semibold leading-snug text-ink" data-phase={phase} data-tracking-message={current}>
      {current}
    </p>
  );
}

function knownCopy(value: string | null | undefined, t: CopyFn) {
  if (!value) return value ?? "";
  if (value === "가상 현장 기록") return t("track.demo.findings");
  if (value === "가상 조치") return t("track.demo.action");
  if (value === "Further inspection" || value === "추가 점검") return t("track.demo.followTitle");
  if (value === "추가 확인") return t("track.demo.followDefault");
  if (value === "Simulated follow-up" || value === "시뮬레이션 후속 업무") return t("track.demo.followDetail");
  if (value === "Demo technician (virtual)" || value === "시연 담당자 (가상)") return t("track.assigneeDemo");
  if (value === "점검 진행을 불러오지 못했습니다." || value === "Could not load inspection progress.") return t("track.err.load");
  return value;
}

export function TrackingAsset({ model }: { model: TrackingModel }) {
  const { t, lang } = useI18n();
  const asset = model.currentAsset;
  const execution = model.current;
  if (model.reportId) {
    const reportAsset = model.allRows.find((item) => item.scenario_id === model.reportId) ?? asset;
    if (reportAsset) {
      return (
        <div className="h-full overflow-y-auto rounded-2xl bg-white shadow-sm shadow-black/[0.04]">
          <ReportCard model={model} asset={reportAsset} onClose={() => model.setReportId(null)} />
        </div>
      );
    }
  }
  if (!asset || !execution) {
    return <div className="flex h-full items-center rounded-2xl bg-white p-5 text-[16px] text-muted shadow-sm shadow-black/[0.04]">{t("track.empty")}</div>;
  }
  const latest = model.activity.length - 1;
  return (
    <div className="flex h-full min-h-0 flex-col rounded-2xl bg-white p-4 shadow-sm shadow-black/[0.04]">
      <p className="text-[14px] font-medium text-muted">{execution.stage === "completed" ? t("track.completedCard") : t("track.inProgressCard")}</p>
      <h3 className="mt-1 font-mono text-[22px] font-semibold leading-none text-ink">{displayAssetId(asset.asset_id)}</h3>
      <p className="mt-2 text-[15px] text-ink">{knownCopy(model.assignee, t)}</p>
      <p className="text-[15px] font-medium text-ink">{stageLabel(execution.stage, t)}</p>
      <div className="mt-2 flex flex-wrap gap-1">
        <SafetyStatusBadge grade={asset.safety_grade} />
        <AnomalyTypeBadge predictedClass={asset.predicted_class} />
        <InspectionPriorityBadge priority={asset.inspection_priority} />
      </div>
      {asset.asset_type !== "circuit" && asset.thermal_image_url ? (
        <div className="mt-3"><ThermalPreview imageUrl={asset.thermal_image_url} label={displayAssetId(asset.asset_id)} compact /></div>
      ) : null}
      <p className="mt-3 text-[15px] leading-6 text-ink">{viewStatus(model, t).text}</p>
      {execution.delay_minutes != null && execution.stage !== "completed" ? (
        <p className="mt-1 text-[14px] text-amber-900">
          {t("track.delayTitle", { minutes: execution.delay_minutes })}
          {execution.delay_reason ? ` ${t("track.reason", { reason: execution.delay_reason })}` : ""}
        </p>
      ) : null}
      {execution.stage === "completed" ? <p className="mt-1 text-[13px] text-muted">{t("track.disclaimer")}</p> : null}
      {execution.report_registered_at ? (
        <button type="button" onClick={() => model.setReportId(asset.scenario_id)} className="mt-3 w-fit rounded-full bg-ink px-3 py-1.5 text-[14px] text-white">{t("track.viewReport")}</button>
      ) : null}
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
        <p className="text-[14px] font-medium text-ink">{t("track.activity")}</p>
        <ol className="mt-2 space-y-0">
          {model.activity.map((event, index) => {
            const copy = activityCopy(event, model.activity, t);
            return (
              <li key={`${event.at}-${event.kind}-${event.message}`} className="inspection-event-in relative pb-3 pl-5">
                <span className={`absolute left-0 top-1.5 h-2.5 w-2.5 rounded-full ${index === latest ? "bg-ink" : "bg-slate-300"}`} />
                {index < latest ? <span className="absolute left-[4px] top-4 h-[calc(100%-4px)] w-px bg-black/10" /> : null}
                <p className="text-[12px] leading-4 text-muted">{formatStamp(event.at, lang)} · {copy.label}</p>
                <p className={`text-[15px] leading-5 ${index === latest ? "font-medium text-ink" : "text-ink"}`}>{copy.text}</p>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

export function TrackingManagement({ model }: { model: TrackingModel }) {
  const { t } = useI18n();
  const editing = model.editingId ? model.allRows.find((item) => item.scenario_id === model.editingId) ?? null : null;
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm shadow-black/[0.04]">
      <h3 className="text-[20px] font-semibold text-ink">{t("track.manage")}</h3>
      <div className="mt-2 flex flex-wrap gap-1">
        {([
          ["all", "track.filter.all"],
          ["completed", "track.filter.completed"],
          ["incomplete", "track.filter.incomplete"],
          ["followup", "track.filter.followup"],
        ] as const).map(([id, key]) => {
          const label = t(key);
          return (
          <button key={id} type="button" onClick={() => model.setFilter(id)} className={`rounded-full px-3 py-1.5 text-[14px] ${model.filter === id ? "bg-ink text-white" : "bg-slate-100 text-ink"}`} aria-pressed={model.filter === id}>
            {label}
          </button>
          );
        })}
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-[15px]">
          <thead className="text-[13px] text-muted">
            <tr>
              <th className="py-1 pr-2">{t("track.col.asset")}</th>
              <th className="py-1 pr-2">{t("track.col.anomaly")}</th>
              <th className="py-1 pr-2">{t("track.col.safety")}</th>
              <th className="py-1 pr-2">{t("track.col.priority")}</th>
              <th className="py-1 pr-2">{t("track.col.rank")}</th>
              <th className="py-1 pr-2">{t("track.col.assignee")}</th>
              <th className="py-1 pr-2">{t("track.col.status")}</th>
              <th className="py-1"> </th>
            </tr>
          </thead>
          <tbody>
            {model.rows.map((item) => {
              const execution = model.executionFor(item.scenario_id);
              const task = model.tasks.find((entry) => entry.scenario_id === item.scenario_id) ?? null;
              return (
                <tr key={item.scenario_id} className="border-t border-black/[0.05]">
                  <td className="py-2 pr-2">{displayAssetId(item.asset_id)}</td>
                  <td className="py-2 pr-2">{item.predicted_class ?? "—"}</td>
                  <td className="py-2 pr-2">{item.safety_grade}</td>
                  <td className="py-2 pr-2">{item.inspection_priority ? t(`priority.${item.inspection_priority}`) : t("priority.NA")}</td>
                  <td className="py-2 pr-2">{item.rank ?? "—"}</td>
                  <td className="py-2 pr-2">{knownCopy(model.assignee, t)}</td>
                  <td className="py-2 pr-2">{execution ? stageLabel(execution.stage, t) : t("track.status.waiting")}</td>
                  <td className="py-2">
                    <div className="flex flex-wrap gap-1">
                      {execution?.report_registered_at ? (
                        <button type="button" className="rounded-full px-3 py-1.5 text-[14px] ring-1 ring-black/10" onClick={() => model.setReportId(item.scenario_id)}>{t("track.viewReport")}</button>
                      ) : null}
                      {!model.playback ? (
                        <button type="button" className="rounded-full px-3 py-1.5 text-[14px] ring-1 ring-black/10" onClick={() => model.setEditingId(item.scenario_id)}>{t("track.record")}</button>
                      ) : null}
                      {task ? (
                        <select aria-label={t("track.followLabel", { id: displayAssetId(item.asset_id) })} value={task.status} onChange={(event) => void model.setTaskStatus(task, event.target.value as FollowUpTask["status"])} className="rounded-full border border-black/10 px-2 py-1.5 text-[14px]">
                          <option value="todo">{t("work.todo")}</option>
                          <option value="in_progress">{t("work.in_progress")}</option>
                          <option value="done">{t("work.done")}</option>
                          <option value="cancelled">{t("work.cancelled")}</option>
                        </select>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editing ? <FieldResultForm model={model} asset={editing} /> : null}
    </section>
  );
}

function ReportCard({ model, asset, onClose }: { model: TrackingModel; asset: WorklistItem; onClose: () => void }) {
  const { t, lang } = useI18n();
  const execution = model.executionFor(asset.scenario_id);
  const instruction = model.instruction(asset.scenario_id);
  const related = model.tasks.filter((task) => task.scenario_id === asset.scenario_id);
  const fieldClass = model.playback ? execution?.virtual_class : asset.field_confirmation?.user_class;
  return (
    <div className="rounded-lg border border-black/[0.06] bg-white p-4 text-sm" data-report-id={`rpt_${execution?.session_id ?? "demo"}_${asset.scenario_id}`}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-lg font-medium text-ink">{displayAssetId(asset.asset_id)}</h3>
        <button type="button" onClick={onClose} className="text-xs text-muted">{t("track.report.close")}</button>
      </div>
      <p className="text-muted">{knownCopy(model.assignee, t)}</p>
      {asset.asset_type !== "circuit" && asset.thermal_image_url ? <div className="mt-2"><ThermalPreview imageUrl={asset.thermal_image_url} label={displayAssetId(asset.asset_id)} compact /></div> : null}
      <dl className="mt-3 space-y-1">
        <div>{t("track.report.started", { time: execution?.started_at ? formatStamp(execution.started_at, lang, "datetime") : "—" })}</div>
        <div>{t("track.report.completed", { time: execution?.completed_at ? formatStamp(execution.completed_at, lang, "datetime") : "—" })}</div>
        <div>{t("track.report.ai", { cls: asset.predicted_class ?? "—", conf: formatConfidence(asset.top1_prob), cp: cpLabel(asset.cp_status, t), candidates: asset.candidate_set.join(" / ") || "—" })}</div>
        <div>{t("track.report.request", { note: instruction.request_note || "—" })}</div>
        <div>{t("track.report.field", { value: fieldClass || "—" })}{model.playback && fieldClass ? ` · ${t("track.report.simulated")}` : ""}</div>
        <div>{t("track.report.action", { value: knownCopy(execution?.action_taken, t) || "—" })}</div>
        <div>{t("track.report.note", { note: instruction.manager_note || "—" })}</div>
        <div>{t("track.report.follow", { value: execution?.field_follow_up ? t("track.report.followRequired") : "—" })}</div>
      </dl>
      <p className="mt-2 text-[13px] text-muted">{t("track.disclaimer")}</p>
      <div className="mt-3 space-y-1">
        {related.map((task) => (
          <p key={task.task_id}>{knownCopy(task.title, t)} · {task.detail ? `${knownCopy(task.detail, t)} · ` : ""}{t(`work.${task.status}`)} · {knownCopy(task.assignee, t) || "—"}</p>
        ))}
      </div>
      {execution?.field_follow_up && !model.playback ? <FollowUpCreate model={model} scenarioId={asset.scenario_id} /> : null}
    </div>
  );
}

function FollowUpCreate({ model, scenarioId }: { model: TrackingModel; scenarioId: string }) {
  const { t } = useI18n();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  return (
    <form
      className="mt-3 flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void model.addFollowUp(
          scenarioId,
          title.trim() || "추가 확인",
          model.assignee === "—" ? "" : model.assignee,
          due,
        );
      }}
    >
      <label className="text-xs">{t("track.follow.title")}<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("track.demo.followTitle")} className="mt-1 block rounded border border-black/10 px-2 py-1 text-sm" /></label>
      <label className="text-xs">{t("track.follow.due")}<input type="date" value={due} onChange={(event) => setDue(event.target.value)} className="mt-1 block rounded border border-black/10 px-2 py-1 text-sm" /></label>
      <button type="submit" className="rounded bg-ink px-2 py-1 text-xs text-white">{t("track.follow.create")}</button>
    </form>
  );
}

function FieldResultForm({ model, asset }: { model: TrackingModel; asset: WorklistItem }) {
  const { t } = useI18n();
  const existing = model.executionFor(asset.scenario_id);
  const [stage, setStage] = useState<ExecutionStage>(existing?.stage ?? "accepted");
  const [delay, setDelay] = useState(existing?.delay_minutes?.toString() ?? "");
  const [reason, setReason] = useState(existing?.delay_reason ?? "");
  const [findings, setFindings] = useState(existing?.findings_note ?? "");
  const [action, setAction] = useState(existing?.action_taken ?? "");
  const [follow, setFollow] = useState(existing?.field_follow_up ?? false);
  const [report, setReport] = useState(Boolean(existing?.report_registered_at));
  const [userClass, setUserClass] = useState("");
  const [workStatus, setWorkStatus] = useState<WorkStatus | "">( "");
  return (
    <form
      className="mt-4 space-y-2 border-t border-black/[0.06] pt-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        void model.saveResult(asset.scenario_id, {
          stage,
          delay_minutes: delay === "" ? null : Number(delay),
          delay_reason: reason,
          findings_note: findings,
          action_taken: action,
          field_follow_up: follow,
          register_report: report && stage === "completed",
          user_class: userClass,
          work_status: workStatus || null,
        });
      }}
    >
      <p className="font-medium">{t("track.form.result", { id: displayAssetId(asset.asset_id) })}</p>
      <label className="block">{t("track.form.stage")}
        <select value={stage} onChange={(event) => setStage(event.target.value as ExecutionStage)} className="mt-1 rounded border border-black/10 px-2 py-1">
          {STAGES.map((item) => <option key={item} value={item}>{stageLabel(item, t)}</option>)}
        </select>
      </label>
      <label className="block">{t("track.form.delayMin")}<input value={delay} onChange={(event) => setDelay(event.target.value)} className="mt-1 w-24 rounded border border-black/10 px-2 py-1" /></label>
      <label className="block">{t("track.form.delayReason")}<input value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1 w-full rounded border border-black/10 px-2 py-1" /></label>
      <label className="block">{t("track.form.findings")}<textarea value={findings} onChange={(event) => setFindings(event.target.value)} className="mt-1 w-full rounded border border-black/10 px-2 py-1" rows={2} /></label>
      <label className="block">{t("track.form.action")}<input value={action} onChange={(event) => setAction(event.target.value)} className="mt-1 w-full rounded border border-black/10 px-2 py-1" /></label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={follow} onChange={(event) => setFollow(event.target.checked)} />{t("track.form.extra")}</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={report} onChange={(event) => setReport(event.target.checked)} disabled={stage !== "completed"} />{t("track.form.register")}</label>
      <label className="block">{t("track.form.class")}<input value={userClass} onChange={(event) => setUserClass(event.target.value)} className="mt-1 w-full rounded border border-black/10 px-2 py-1" /></label>
      <label className="block">{t("track.form.work")}
        <select value={workStatus} onChange={(event) => setWorkStatus(event.target.value as WorkStatus | "")} className="mt-1 rounded border border-black/10 px-2 py-1">
          <option value="">{t("track.form.workKeep")}</option>
          <option value="todo">{t("work.todo")}</option>
          <option value="in_progress">{t("work.in_progress")}</option>
          <option value="done">{t("work.done")}</option>
          <option value="cancelled">{t("work.cancelled")}</option>
        </select>
      </label>
      <p className="text-xs text-muted">{t("track.report.policy")}</p>
      <button type="submit" className="rounded bg-ink px-3 py-1.5 text-sm text-white">{t("track.form.save")}</button>
    </form>
  );
}
