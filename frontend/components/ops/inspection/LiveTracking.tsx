"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ThermalPreview } from "@/components/ThermalPreview";
import { AnomalyTypeBadge, InspectionPriorityBadge, SafetyStatusBadge } from "@/components/ops/WorklistBadges";
import {
  createFollowUp,
  createFollowUpDraft,
  listFieldExecution,
  listFollowUps,
  saveFieldConfirmation,
  saveFieldExecution,
  saveWorkStatus,
  updateFollowUp,
  getInspectionSession,
} from "@/lib/api";
import { electricalAlarmLabels, overviewActionLine } from "@/lib/asset-detail-copy";
import { formatConfidence } from "@/lib/format";
import {
  emptyInstruction,
  isPlanned,
  resolveExecutionOrder,
  selectableAssets,
  type ExecutionStage,
  type FieldExecution,
  type FollowUpTask,
  type InspectionSession,
  type PlanInstruction,
} from "@/lib/inspection-session";
import { formatStamp, useI18n } from "@/lib/i18n";
import type { CopyFn } from "@/lib/i18n-dict";
import { withMonoIds } from "@/components/MonoId";
import { displayAssetId } from "@/lib/site-layout";
import type { InspectionWorklist, WorkStatus, WorklistItem } from "@/lib/types";

const STAGES: ExecutionStage[] = ["accepted", "safety", "panel", "recording", "completed"];
const CIRCUIT_STAGES: ExecutionStage[] = ["accepted", "safety", "recording", "completed"];
const STAGE_KEYS = ["track.stage.accepted", "track.stage.safety", "track.stage.panel", "track.stage.recording", "track.stage.completed"];
const CIRCUIT_STAGE_KEYS = ["track.stage.accepted", "track.stage.safety", "track.stage.recording", "track.stage.completed"];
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
    const assets = selectedIds
      .map((id) => catalogOf(result).find((item) => item.scenario_id === id))
      .filter((item): item is WorklistItem => Boolean(item));
    if (assets.length > 0) return buildPlanScript(assets);
  }
  return buildPanelScript(result, [result.inspection[0] ?? result.review[0]].filter((item): item is WorklistItem => Boolean(item)));
}

function finishBeats(asset: WorklistItem, last: boolean, noun: "회로" | "패널", followUp: boolean): Beat[] {
  const name = displayAssetId(asset.asset_id);
  const beats: Beat[] = [
    { stage: "completed", scenarioId: asset.scenario_id, message: `담당자가 ${name} ${noun}의 점검을 완료했습니다.` },
    { stage: "completed", scenarioId: asset.scenario_id, message: "점검 보고서가 등록되었습니다.", report: true, openReport: last },
  ];
  if (followUp) {
    beats.push({
      stage: "completed",
      scenarioId: asset.scenario_id,
      message: "추가 확인이 필요한 후속 업무가 등록되었습니다.",
      report: true,
      openReport: last,
      followUp: true,
      holdFilter: !last,
    });
  }
  return beats;
}

function circuitBeats(asset: WorklistItem, last: boolean): Beat[] {
  const name = displayAssetId(asset.asset_id);
  const action = overviewActionLine(asset) || asset.recommended_action;
  return [
    { stage: "accepted", scenarioId: asset.scenario_id, message: "담당자가 점검 업무를 접수했습니다." },
    { stage: "safety", scenarioId: asset.scenario_id, message: "담당자가 회로 안전 상태를 확인하고 있습니다." },
    {
      stage: "recording",
      scenarioId: asset.scenario_id,
      message: `담당자가 ${name} 회로의 점검 결과를 기록하고 있습니다.`,
      findings: "가상 현장 기록",
      action: action || "가상 조치",
      followUp: true,
    },
    ...finishBeats(asset, last, "회로", true),
  ];
}

function panelAssetBeats(asset: WorklistItem, firstPanel: boolean, last: boolean): Beat[] {
  const name = displayAssetId(asset.asset_id);
  const action = overviewActionLine(asset) || asset.recommended_action;
  const userClass = asset.candidate_set[0] ?? asset.predicted_class ?? "";
  const followUp = asset.queue !== "inspection";
  const beats: Beat[] = [
    { stage: "accepted", scenarioId: asset.scenario_id, message: "담당자가 점검 업무를 접수했습니다." },
    { stage: "safety", scenarioId: asset.scenario_id, message: `담당자가 ${name} 안전 상태를 확인하고 있습니다.` },
    { stage: "panel", scenarioId: asset.scenario_id, message: `${name} 패널의 점검을 시작했습니다.` },
    { stage: "panel", scenarioId: asset.scenario_id, message: action ? `현재 ${action}` : "패널 점검을 진행하고 있습니다." },
  ];
  if (firstPanel) {
    beats.push({
      stage: "panel",
      scenarioId: asset.scenario_id,
      message: "추가 검사로 예상보다 30분 더 소요될 예정입니다.",
      delayMinutes: 30,
      delayReason: "추가 검사",
    });
  }
  beats.push({
    stage: "recording",
    scenarioId: asset.scenario_id,
    message: `담당자가 ${name} 패널의 점검 결과를 기록하고 있습니다.`,
    findings: "가상 현장 기록",
    action: action || "가상 조치",
    userClass,
    followUp,
  });
  beats.push(...finishBeats(asset, last, "패널", followUp));
  return beats;
}

function buildPlanScript(assets: WorklistItem[]): Beat[] {
  const beats: Beat[] = [];
  let seenPanel = false;
  assets.forEach((asset, index) => {
    const last = index === assets.length - 1;
    if (asset.asset_type === "circuit") beats.push(...circuitBeats(asset, last));
    else {
      beats.push(...panelAssetBeats(asset, !seenPanel, last));
      seenPanel = true;
    }
  });
  return beats;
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
  autostart = false,
}: {
  enabled: boolean;
  mode: "live" | "demo";
  plan: InspectionSession | null;
  result: InspectionWorklist | null;
  siteName: string;
  autostart?: boolean;
}) {
  const demo = mode === "demo";
  const script = useMemo(() => {
    if (!result) return [];
    if (demo) return buildScript(result);
    const selected = plan?.selected_ids ?? [];
    return buildScript(result, resolveExecutionOrder(selectableAssets(result), selected, plan?.execution_order));
  }, [result, demo, plan?.selected_ids, plan?.execution_order]);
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
  const simNotes = useRef<Record<string, { findings: string; action: string; delay: number | null; reason: string; followUp: boolean }>>({});
  const simStarted = useRef<Set<string>>(new Set());
  const simChains = useRef<Record<string, Promise<void>>>({});

  function resetSimNotes() {
    simNotes.current = {};
    simStarted.current = new Set();
  }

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
    rememberBeat(item);
    persistBeat(item);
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
            assignee: demo ? "Demo technician (virtual)" : session?.plan_assignee || "",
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
    : result
      ? resolveExecutionOrder(selectableAssets(result), session?.selected_ids ?? [], session?.execution_order)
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

  function rememberBeat(item: Beat) {
    if (!item.scenarioId) return;
    const previous = simNotes.current[item.scenarioId] ?? { findings: "", action: "", delay: null, reason: "", followUp: false };
    simNotes.current[item.scenarioId] = {
      findings: item.findings ?? previous.findings,
      action: item.action ?? previous.action,
      delay: item.delayMinutes ?? previous.delay,
      reason: item.delayReason ?? previous.reason,
      followUp: Boolean(item.followUp) || previous.followUp,
    };
  }

  function persistBeat(item: Beat) {
    if (demo || !session || !isPlanned(session.status) || !item.scenarioId) return;
    if (!session.selected_ids.includes(item.scenarioId)) return;
    const scenarioId = item.scenarioId;
    const note = simNotes.current[scenarioId] ?? { findings: "", action: "", delay: null, reason: "", followUp: false };
    const enqueue = (job: () => Promise<unknown>) => {
      const previous = simChains.current[scenarioId] ?? Promise.resolve();
      simChains.current[scenarioId] = previous.then(() => job().then(() => undefined, () => undefined));
    };
    if (item.report) {
      enqueue(() =>
        saveFieldExecution(session.session_id, scenarioId, {
          stage: "completed",
          delay_minutes: note.delay,
          delay_reason: note.reason,
          findings_note: note.findings,
          action_taken: note.action,
          field_follow_up: note.followUp,
          register_report: true,
        }),
      );
      enqueue(() => saveWorkStatus(scenarioId, "done"));
      return;
    }
    if (simStarted.current.has(scenarioId)) return;
    simStarted.current.add(scenarioId);
    enqueue(() => saveWorkStatus(scenarioId, "in_progress"));
  }

  const autostarted = useRef(false);
  function beginSimulation() {
    resetSimNotes();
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
  }
  const beginRef = useRef(beginSimulation);
  beginRef.current = beginSimulation;
  useEffect(() => {
    if (!autostart || demo || !enabled || !result || autostarted.current) return;
    if ((plan?.selected_ids.length ?? 0) === 0) return;
    autostarted.current = true;
    beginRef.current();
  }, [autostart, demo, enabled, result, plan?.selected_ids]);

  return {
    demo,
    simulating,
    playback,
    canSimulate: !demo && (session?.selected_ids.length ?? 0) > 0,
    siteName,
    session,
    assignee: demo ? "Demo technician (virtual)" : session?.plan_assignee || "—",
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
    activeCircuitId:
      currentAsset && currentAsset.asset_type === "circuit" && current && (current.stage === "safety" || current.stage === "recording")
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
      beginSimulation();
    },
    stopSimulation() {
      resetSimNotes();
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
      resetSimNotes();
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

function allInspectionsDone(model: TrackingModel) {
  return model.playback && !model.playing && model.counts.total > 0 && model.counts.done === model.counts.total && model.activity.length > 0;
}

function viewStatus(model: TrackingModel, t: CopyFn): Presented {
  const assetId = model.currentAsset ? displayAssetId(model.currentAsset.asset_id) : "";
  const last = model.current?.events[model.current.events.length - 1];
  const nextPanel = Boolean(
    last?.kind === "accepted" &&
      model.allRows.some((row) => row.scenario_id !== model.current?.scenario_id && model.executionFor(row.scenario_id)?.stage === "completed"),
  );
  const presented = presentStatus(model.message, last?.kind, assetId, last?.kind === "delay" ? model.current?.delay_minutes ?? null : null, nextPanel, t);
  if (allInspectionsDone(model)) return { text: t("track.msg.allDone"), icon: "check", label: t("track.label.completed") };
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

function barState(index: number, stage: ExecutionStage | null, stages: ExecutionStage[]): "done" | "active" | "pending" {
  if (!stage) return "pending";
  if (stage === "completed") return "done";
  const current = stages.indexOf(stage);
  if (current < 0) return "pending";
  if (index < current) return "done";
  if (index === current) return "active";
  return "pending";
}

export function TrackingHeader({ model, onExit }: { model: TrackingModel; onExit: () => void }) {
  const { t } = useI18n();
  const stage = model.current?.stage ?? null;
  const circuitTrack = model.currentAsset?.asset_type === "circuit";
  const stageKeys = circuitTrack ? CIRCUIT_STAGE_KEYS : STAGE_KEYS;
  const stageValues = circuitTrack ? CIRCUIT_STAGES : STAGES;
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
          <h2 className="text-[28px] font-bold leading-tight text-ink">{t("track.title")}</h2>
          <p className="mt-1 text-[22px] font-medium text-ink">{model.siteName}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {model.playback ? <span className="rounded-full bg-amber-100 px-3 py-1.5 text-[14px] text-amber-950">{t("track.simulated")}</span> : null}
          {model.canSimulate && !model.simulating ? (
            <button type="button" onClick={model.startSimulation} className="rounded-full bg-ink px-3 py-1.5 text-[14px] font-medium text-white">{t("track.start")}</button>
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
          <button type="button" onClick={onExit} className="rounded-full bg-white px-3 py-1.5 text-[14px] font-medium text-ink ring-1 ring-black/10">{t("track.back")}</button>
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
            <dd className="mt-1 text-[32px] font-bold leading-none tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex min-h-[5.25rem] items-center gap-3">
        <StageIcon key={`${headline.icon}:${headline.text}`} name={headline.icon} paused={model.motionPaused || stage === "completed"} />
        <LiveMessage text={headline.text} ids={model.currentAsset ? [displayAssetId(model.currentAsset.asset_id)] : []} />
      </div>
      <ol className={`mt-3 grid gap-3 ${circuitTrack ? "grid-cols-4" : "grid-cols-5"}`}>
        {stageKeys.map((key, index) => {
          const label = t(key);
          const state = barState(index, stage, stageValues);
          const pulsing = state === "active";
          return (
            <li key={label} className="min-w-0">
              <span data-state={state} className={`inspection-capsule ${pulsing && model.motionPaused ? "inspection-motion-paused" : ""}`} />
              <span className={`mt-2 block text-center text-[18px] font-semibold leading-5 ${state === "active" ? "text-red-700" : state === "pending" ? "text-slate-600" : "text-ink"}`}>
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
            <p className="text-[16px] font-medium tabular-nums">{t("track.delayTitle", { minutes: delay.delay_minutes ?? 0 })}</p>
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
  return `rounded-full px-3 py-1.5 text-[14px] font-medium disabled:cursor-default disabled:opacity-40 ${active ? "bg-ink text-white" : "bg-white text-ink ring-1 ring-black/10"}`;
}

function LiveMessage({ text, ids = [] }: { text: string; ids?: string[] }) {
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
    <p className="inspection-message m-0 flex-1 self-center p-0 text-[30px] font-bold leading-snug text-ink" data-phase={phase} data-tracking-message={current}>
      {withMonoIds(current, ids)}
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
  const listRef = useRef<HTMLOListElement>(null);
  const stickRef = useRef(true);
  const countRef = useRef(0);
  const asset = model.currentAsset;
  const execution = model.current;
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const onScroll = () => {
      const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
      stickRef.current = gap < 32;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [asset?.scenario_id]);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (model.activity.length < countRef.current) stickRef.current = true;
    countRef.current = model.activity.length;
    if (!stickRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [model.activity]);
  if (!asset || !execution) {
    return <div className="flex h-full items-center rounded-2xl bg-white p-5 text-[16px] text-muted shadow-sm shadow-black/[0.04]">{t("track.empty")}</div>;
  }
  const live = execution.stage !== "completed";
  const latest = model.activity.length - 1;
  const assetId = displayAssetId(asset.asset_id);
  return (
    <div className="flex h-full min-h-0 flex-col rounded-2xl bg-white p-3 shadow-sm shadow-black/[0.04]">
      <div className="flex shrink-0 items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className={`text-[13px] font-medium leading-4 ${live ? "text-red-700" : "text-muted"}`}>{live ? t("track.inProgressCard") : t("track.completedCard")}</p>
          <h3 className="mt-1 font-mono text-[18px] font-semibold leading-none text-ink">{assetId}</h3>
          <p className="mt-1.5 text-[13px] leading-4 text-ink">{knownCopy(model.assignee, t)}</p>
          <p className={`text-[13px] font-medium leading-4 ${live ? "text-red-700" : "text-ink"}`}>{stageLabel(execution.stage, t)}</p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            <SafetyStatusBadge grade={asset.safety_grade} />
            {asset.asset_type === "circuit" ? (
              asset.queue === "urgent" ? <span className="inline-flex rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-red-800">{t("plan.immediate")}</span> : <InspectionPriorityBadge priority={asset.inspection_priority} />
            ) : (
              <>
                <AnomalyTypeBadge predictedClass={asset.predicted_class} />
                {asset.queue === "urgent" ? <span className="inline-flex rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-red-800">{t("plan.immediate")}</span> : <InspectionPriorityBadge priority={asset.inspection_priority} />}
              </>
            )}
          </div>
          {asset.asset_type === "circuit" && electricalAlarmLabels(asset, t).length > 0 ? <p className="mt-1.5 text-[13px] leading-4 text-ink">{electricalAlarmLabels(asset, t).join(" · ")}</p> : null}
        </div>
        {asset.asset_type !== "circuit" && asset.thermal_image_url ? (
          <div className="tracking-thermal">
            <ThermalPreview imageUrl={asset.thermal_image_url} label={assetId} compact />
          </div>
        ) : null}
      </div>
      <div className="mt-2 min-h-[5.25rem] shrink-0">
        <p className="text-[14px] leading-5 text-ink">{withMonoIds(viewStatus(model, t).text, [assetId])}</p>
        {execution.delay_minutes != null && execution.stage !== "completed" ? (
          <p className="mt-1 text-[13px] leading-4 tabular-nums text-amber-900">
            {t("track.delayTitle", { minutes: execution.delay_minutes })}
            {execution.delay_reason ? ` ${t("track.reason", { reason: execution.delay_reason })}` : ""}
          </p>
        ) : null}
        {execution.stage === "completed" ? <p className="mt-1 text-[13px] leading-4 text-muted">{t("track.disclaimer")}</p> : null}
        {execution.report_registered_at ? (
          <button type="button" onClick={() => model.setReportId(asset.scenario_id)} className="mt-2 w-fit rounded-full bg-ink px-3 py-1.5 text-[14px] text-white">{t("track.viewReport")}</button>
        ) : null}
      </div>
      <div className="mt-2 flex min-h-[10.5rem] flex-1 flex-col">
        <p className="shrink-0 text-[14px] font-medium text-ink">{t("track.activity")}</p>
        <ol ref={listRef} className="mt-1.5 min-h-0 flex-1 overflow-y-auto pr-1">
          {model.activity.map((event, index) => {
            const copy = activityCopy(event, model.activity, t);
            const current = live && index === latest;
            return (
              <li key={`${event.at}-${event.kind}-${event.message}`} className="inspection-event-in relative pb-3 pl-5" data-activity-current={current ? "true" : "false"}>
                <span className={`absolute left-0 top-1.5 h-2.5 w-2.5 rounded-full ${current ? "bg-red-600" : "bg-slate-300"}`} />
                {index < latest ? <span className="absolute left-[4px] top-4 h-[calc(100%-4px)] w-px bg-black/10" /> : null}
                <p className={`text-[12px] leading-4 ${current ? "text-red-700" : "text-muted"}`}>{formatStamp(event.at, lang)} · {copy.label}</p>
                <p className={`text-[14px] leading-5 ${current ? "font-medium text-red-700" : "text-ink"}`}>{withMonoIds(copy.text, [event.assetId])}</p>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

function inspectionFinished(model: TrackingModel) {
  const complete = model.counts.total > 0 && model.counts.done === model.counts.total;
  if (!complete || model.demo) return false;
  if (model.playback) return !model.playing && model.activity.length > 0;
  return true;
}

function followUpCandidates(model: TrackingModel) {
  if (!inspectionFinished(model)) return [];
  return model.allRows.filter((item) => {
    const execution = model.executionFor(item.scenario_id);
    const task = model.tasks.find((entry) => entry.scenario_id === item.scenario_id);
    const openTask = Boolean(task && (task.status === "todo" || task.status === "in_progress"));
    const incomplete = !execution || execution.stage !== "completed";
    const needsDiagnosis = Boolean(execution?.field_follow_up) && (item.queue === "review" || item.queue === "urgent");
    return incomplete || openTask || needsDiagnosis;
  });
}

export function TrackingManagement({ model, onOpenDraft }: { model: TrackingModel; onOpenDraft?: (session: InspectionSession) => void }) {
  const { t } = useI18n();
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState(false);
  const finished = inspectionFinished(model);
  const candidates = followUpCandidates(model);
  const editing = model.editingId ? model.allRows.find((item) => item.scenario_id === model.editingId) ?? null : null;
  return (
    <section data-track-order={model.allRows.map((item) => item.scenario_id).join(",")} className="rounded-2xl bg-white p-4 shadow-sm shadow-black/[0.04]">
      <h3 className="text-[20px] font-bold text-ink">{t("track.manage")}</h3>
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
                <tr key={item.scenario_id} data-track-asset={item.scenario_id} className="border-t border-black/[0.05]">
                  <td className="py-2 pr-2 font-mono">{displayAssetId(item.asset_id)}</td>
                  <td className="py-2 pr-2">{item.asset_type === "circuit" ? electricalAlarmLabels(item, t).join(" · ") || t("anomaly.none") : item.predicted_class ?? "—"}</td>
                  <td className="py-2 pr-2">{item.safety_grade}</td>
                  <td className="py-2 pr-2">{item.queue === "urgent" ? t("plan.immediate") : item.inspection_priority ? t(`priority.${item.inspection_priority}`) : t("priority.NA")}</td>
                  <td className="py-2 pr-2 tabular-nums">{item.rank ?? "—"}</td>
                  <td className="py-2 pr-2">{knownCopy(model.assignee, t)}</td>
                  <td className="py-2 pr-2">{execution ? stageLabel(execution.stage, t) : t("track.status.waiting")}</td>
                  <td className="py-2">
                    <div className="flex flex-wrap gap-1">
                      {execution?.report_registered_at ? (
                        <button type="button" className="rounded-full px-3 py-1.5 text-[14px] font-medium ring-1 ring-black/10" onClick={() => model.setReportId(item.scenario_id)}>{t("track.viewReport")}</button>
                      ) : null}
                      {!model.playback ? (
                        <button type="button" className="rounded-full px-3 py-1.5 text-[14px] font-medium ring-1 ring-black/10" onClick={() => model.setEditingId(item.scenario_id)}>{t("track.record")}</button>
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
      {finished ? (
        <div className="mt-4 rounded-lg border border-black/[0.06] bg-[#f7f7f5] p-3" data-follow-up={candidates.length > 0 ? "ready" : "none"}>
          <h4 className="text-sm font-bold text-ink">{t("follow.propose")}</h4>
          <p className="mt-1 text-sm text-ink">{t("follow.body")}</p>
          {candidates.length === 0 ? <p className="mt-2 text-sm text-muted">{t("follow.none")}</p> : (
            <ul className="mt-2 space-y-1 text-sm">
              {candidates.map((item) => (
                <li key={item.scenario_id} className="font-mono text-ink">{displayAssetId(item.asset_id)}</li>
              ))}
            </ul>
          )}
          {draftError ? <p className="mt-2 text-sm text-red-700">{t("follow.error")}</p> : null}
          {candidates.length > 0 && model.session && onOpenDraft ? (
            <button
              type="button"
              disabled={drafting}
              onClick={() => {
                if (!model.session || !onOpenDraft) return;
                setDrafting(true);
                setDraftError(false);
                void createFollowUpDraft(model.session.session_id, candidates.map((item) => item.scenario_id))
                  .then((draft) => onOpenDraft(draft))
                  .catch(() => {
                    setDraftError(true);
                    setDrafting(false);
                  });
              }}
              className="mt-3 rounded bg-ink px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
            >
              {drafting ? t("follow.creating") : t("follow.create")}
            </button>
          ) : null}
        </div>
      ) : null}
      {editing ? <FieldResultForm model={model} asset={editing} /> : null}
      {model.reportId ? <ResultsModal model={model} onClose={() => model.setReportId(null)} /> : null}
    </section>
  );
}

function storedWork(execution: FieldExecution | null, t: CopyFn) {
  const findings = knownCopy(execution?.findings_note, t).trim();
  const action = knownCopy(execution?.action_taken, t).trim();
  return [findings, action].filter(Boolean).join("\n");
}

function ResultsModal({ model, onClose }: { model: TrackingModel; onClose: () => void }) {
  const { t, lang } = useI18n();
  const asset = model.allRows.find((item) => item.scenario_id === model.reportId) ?? null;
  const execution = asset ? model.executionFor(asset.scenario_id) : null;
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  if (!asset || !execution) return null;
  const completed = execution.stage === "completed";
  const circuit = asset.asset_type === "circuit";
  const fieldClass = model.playback ? execution.virtual_class : asset.field_confirmation?.user_class;
  const work = storedWork(execution, t);
  const ai = asset.predicted_class
    ? `${asset.predicted_class} · ${formatConfidence(asset.top1_prob)}`
    : "—";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="inspection-results-title">
      <div className="results-modal-backdrop absolute inset-0 bg-ink/45" />
      <div className="results-modal relative flex max-h-[min(48rem,calc(100dvh-2rem))] w-[min(34rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl bg-white text-ink shadow-sm shadow-black/10" data-report-id={`rpt_${execution.session_id || "demo"}_${asset.scenario_id}`}>
        <div className="flex items-start justify-between gap-3 px-5 pt-5">
          <div className="min-w-0">
            <p id="inspection-results-title" className="text-[13px] font-medium text-muted">{t("track.results.title")}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <h3 className="font-mono text-[22px] font-semibold leading-none">{displayAssetId(asset.asset_id)}</h3>
              <span className={`inline-flex items-center gap-1 text-[14px] font-medium ${completed ? "text-emerald-700" : "text-ink"}`}>
                {completed ? (
                  <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                    <circle cx="8" cy="8" r="6.25" />
                    <path d="M5 8.2 7 10.1 11 6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ) : null}
                {stageLabel(execution.stage, t)}
              </span>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label={t("track.report.close")} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted hover:bg-black/[0.04]">
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <dl className="space-y-3 text-[15px]">
            <div>
              <dt className="text-[13px] text-muted">{t("track.results.site")}</dt>
              <dd>{model.siteName}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">{t("track.results.assignee")}</dt>
              <dd>{knownCopy(model.assignee, t) || "—"}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">{t("track.results.completed")}</dt>
              <dd className="tabular-nums">{execution.completed_at ? formatStamp(execution.completed_at, lang, "datetime") : "—"}</dd>
            </div>
            {circuit ? (
              <div>
                <dt className="text-[13px] text-muted">{t("detail.electrical")}</dt>
                <dd>{electricalAlarmLabels(asset, t).join(" · ") || "—"}</dd>
              </div>
            ) : (
              <>
                <div>
                  <dt className="text-[13px] text-muted">{t("track.results.ai")}</dt>
                  <dd className="tabular-nums">{ai}</dd>
                </div>
                <div>
                  <dt className="text-[13px] text-muted">{t("track.results.field")}</dt>
                  <dd>{fieldClass || "—"}</dd>
                </div>
              </>
            )}
            <div>
              <dt className="text-[13px] text-muted">{t("track.results.work")}</dt>
              <dd className="mt-1 whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 leading-6">{work || "—"}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">{t("track.results.notes")}</dt>
              <dd className="mt-1 rounded-lg bg-slate-50 px-3 py-2 leading-6 text-muted">{t("track.results.noNotes")}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">{t("track.results.follow")}</dt>
              <dd className={execution.field_follow_up ? "font-medium text-orange-700" : ""}>
                {execution.field_follow_up ? t("track.results.followYes") : t("track.results.followNo")}
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-[12px] leading-5 text-muted">{t("track.disclaimer")}</p>
          {model.playback ? <p className="mt-2 text-[12px] text-muted">{t("track.results.simulated")}</p> : null}
        </div>
        <div className="flex justify-end px-5 pb-5">
          <button type="button" onClick={onClose} className="rounded-full bg-ink px-4 py-1.5 text-[14px] font-medium text-white">{t("track.report.close")}</button>
        </div>
      </div>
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
      <button type="submit" className="rounded bg-ink px-2 py-1 text-xs font-medium text-white">{t("track.follow.create")}</button>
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
  const [workStatus, setWorkStatus] = useState<WorkStatus | "">("");
  const circuit = asset.asset_type === "circuit";
  const stages = circuit ? CIRCUIT_STAGES : STAGES;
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
          user_class: circuit ? "" : userClass,
          work_status: circuit ? null : workStatus || null,
        });
      }}
    >
      <p className="font-medium">{withMonoIds(t("track.form.result", { id: displayAssetId(asset.asset_id) }), [displayAssetId(asset.asset_id)])}</p>
      <label className="block">{t("track.form.stage")}
        <select value={stage} onChange={(event) => setStage(event.target.value as ExecutionStage)} className="mt-1 rounded border border-black/10 px-2 py-1">
          {stages.map((item) => <option key={item} value={item}>{stageLabel(item, t)}</option>)}
        </select>
      </label>
      <label className="block">{t("track.form.delayMin")}<input value={delay} onChange={(event) => setDelay(event.target.value)} className="mt-1 w-24 rounded border border-black/10 px-2 py-1" /></label>
      <label className="block">{t("track.form.delayReason")}<input value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1 w-full rounded border border-black/10 px-2 py-1" /></label>
      <label className="block">{t("track.form.findings")}<textarea value={findings} onChange={(event) => setFindings(event.target.value)} className="mt-1 w-full rounded border border-black/10 px-2 py-1" rows={2} /></label>
      <label className="block">{t("track.form.action")}<input value={action} onChange={(event) => setAction(event.target.value)} className="mt-1 w-full rounded border border-black/10 px-2 py-1" /></label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={follow} onChange={(event) => setFollow(event.target.checked)} />{t("track.form.extra")}</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={report} onChange={(event) => setReport(event.target.checked)} disabled={stage !== "completed"} />{t("track.form.register")}</label>
      {circuit ? null : (
        <label className="block">{t("track.form.class")}<input value={userClass} onChange={(event) => setUserClass(event.target.value)} className="mt-1 w-full rounded border border-black/10 px-2 py-1" /></label>
      )}
      {circuit ? null : (
        <label className="block">{t("track.form.work")}
          <select value={workStatus} onChange={(event) => setWorkStatus(event.target.value as WorkStatus | "")} className="mt-1 rounded border border-black/10 px-2 py-1">
            <option value="">{t("track.form.workKeep")}</option>
            <option value="todo">{t("work.todo")}</option>
            <option value="in_progress">{t("work.in_progress")}</option>
            <option value="done">{t("work.done")}</option>
            <option value="cancelled">{t("work.cancelled")}</option>
          </select>
        </label>
      )}
      <p className="text-xs text-muted">{t("track.report.policy")}</p>
      <button type="submit" className="rounded bg-ink px-3 py-1.5 text-sm font-medium text-white">{t("track.form.save")}</button>
    </form>
  );
}
