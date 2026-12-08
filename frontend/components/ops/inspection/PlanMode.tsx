"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnomalyTypeBadge, InspectionPriorityBadge, SafetyStatusBadge } from "@/components/ops/WorklistBadges";
import { createInspectionSession, generateInspectionPlan, getInspectionWorklist, saveInspectionSession, submitInspectionSession } from "@/lib/api";
import {
  datasetLines,
  electricalAlarmLabels,
  evidenceLimitations,
  literatureRefs,
  operatorSteps,
  overviewActionLine,
  pairGuide,
} from "@/lib/asset-detail-copy";
import { formatConfidence } from "@/lib/format";
import { PLAN_ASSIGNEE, rememberResume, resolveExecutionOrder, selectableAssets, type InspectionSession, type PlanStage } from "@/lib/inspection-session";
import { useI18n } from "@/lib/i18n";
import { cpLabel } from "@/lib/ops-labels";
import { DEMO_SITES, SITE_SCENARIOS, displayAssetId, type SiteId } from "@/lib/site-layout";
import type { WorklistItem } from "@/lib/types";

const STAGE_IDS = ["assets", "safety", "cp", "priority", "instructions", "plan"] as const;
const REVEAL_STEP_MS = 420;
const REVEAL_HOLD_MS = 280;

function isSiteId(value: string | null): value is SiteId {
  return DEMO_SITES.some((site) => site.id === value);
}

function reasonKey(item: WorklistItem) {
  if (item.queue === "urgent") return "ai.reason.urgent";
  if (item.cp_status === "top2") return "ai.reason.top2";
  if (item.cp_status === "uncertain") return "ai.reason.uncertain";
  if (item.queue === "review") return "ai.reason.review";
  return "ai.reason.inspection";
}

function taskKey(item: WorklistItem) {
  if (item.queue === "urgent") return "ai.task.safety";
  if (item.queue === "review") return "ai.task.review";
  return "ai.task.panel";
}

function stagesReady(stages: PlanStage[]) {
  return STAGE_IDS.every((id) => stages.some((stage) => stage.id === id && stage.status === "completed"));
}

function ClipboardIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="6" y="4" width="12" height="16" rx="2" />
      <path d="M9 4.5h6v2H9z" />
      <path d="M9 11h6M9 15h4" />
    </svg>
  );
}

function SparkIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M12 3l1.2 4.2L17.5 8.5 13.2 9.7 12 14l-1.2-4.3L6.5 8.5l4.3-1.3z" />
      <path d="M18 14l.5 1.8 1.8.5-1.8.5L18 18.6l-.5-1.8-1.8-.5 1.8-.5z" />
    </svg>
  );
}

function MiniCheck() {
  return (
    <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-ink/[0.06] text-ink" aria-hidden>
      <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M3.5 8.2 6.4 11 12.5 4.8" />
      </svg>
    </span>
  );
}

function StageMark({ status }: { status: "waiting" | "active" | "done" }) {
  if (status === "done") {
    return (
      <span className="plan-add-check grid h-5 w-5 place-items-center rounded-full bg-emerald-500 text-white" aria-hidden>
        <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3.5 8.2 6.4 11 12.5 4.8" />
        </svg>
      </span>
    );
  }
  if (status === "active") {
    return <span className="h-5 w-5 animate-spin rounded-full border-2 border-ink/15 border-t-ink" aria-hidden />;
  }
  return <span className="h-5 w-5 rounded-full border-2 border-slate-300" aria-hidden />;
}

export function PlanMode() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get("site");
  const siteId: SiteId = isSiteId(requested) ? requested : "daejeon-a";
  const siteName = DEMO_SITES.find((site) => site.id === siteId)?.name ?? siteId;
  const scenarioIds = SITE_SCENARIOS[siteId];
  const request = useRef(0);
  const [view, setView] = useState<"choose" | "generating" | "result">("choose");
  const [session, setSession] = useState<InspectionSession | null>(null);
  const [stages, setStages] = useState<PlanStage[]>([]);
  const [order, setOrder] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<WorklistItem[]>([]);
  const [busy, setBusy] = useState<"manual" | "ai" | "approve" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [serverReady, setServerReady] = useState(false);
  const [reveal, setReveal] = useState({ done: 0, active: null as number | null });
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    setCatalog([]);
    void getInspectionWorklist(scenarioIds)
      .then((result) => {
        if (!stop) setCatalog(selectableAssets(result));
      })
      .catch(() => {
        if (!stop) setError("mode.error");
      });
    return () => {
      stop = true;
    };
  }, [scenarioIds]);

  useEffect(() => {
    if (!serverReady || view !== "generating" || error) return;
    const token = request.current;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setReveal({ done: STAGE_IDS.length, active: null });
      setView("result");
      return;
    }
    const timers: number[] = [];
    STAGE_IDS.forEach((_, index) => {
      timers.push(window.setTimeout(() => {
        if (request.current !== token) return;
        setReveal({ done: index, active: index });
      }, index * REVEAL_STEP_MS));
    });
    timers.push(window.setTimeout(() => {
      if (request.current !== token) return;
      setReveal({ done: STAGE_IDS.length, active: null });
    }, STAGE_IDS.length * REVEAL_STEP_MS));
    timers.push(window.setTimeout(() => {
      if (request.current !== token) return;
      setView("result");
    }, STAGE_IDS.length * REVEAL_STEP_MS + REVEAL_HOLD_MS));
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [serverReady, view, error]);

  const items = useMemo(() => {
    const byId = new Map(catalog.map((item) => [item.scenario_id, item]));
    return order.map((id) => byId.get(id)).filter((item): item is WorklistItem => Boolean(item));
  }, [catalog, order]);

  async function startManual() {
    setBusy("manual");
    setError(null);
    try {
      const created = await createInspectionSession(siteId, scenarioIds, null);
      rememberResume(created.session_id, "plan");
      router.push("/dashboard");
    } catch {
      setBusy(null);
      setError("mode.error");
    }
  }

  async function startAi() {
    const token = request.current + 1;
    request.current = token;
    setBusy("ai");
    setError(null);
    setServerReady(false);
    setReveal({ done: 0, active: null });
    setStages([]);
    setSession(null);
    setView("generating");
    try {
      const payload = await generateInspectionPlan(siteId, scenarioIds);
      if (request.current !== token) return;
      if (!stagesReady(payload.stages)) throw new Error("incomplete");
      const nextOrder = resolveExecutionOrder(catalog, payload.session.selected_ids, payload.session.execution_order);
      setSession(payload.session);
      setStages(payload.stages);
      setOrder(nextOrder.length > 0 ? nextOrder : payload.session.execution_order ?? payload.session.selected_ids);
      setServerReady(true);
    } catch {
      if (request.current !== token) return;
      setSession(null);
      setServerReady(false);
      setError("ai.error");
    } finally {
      if (request.current === token) setBusy(null);
    }
  }

  function move(index: number, delta: number) {
    setOrder((current) => {
      const next = current.slice();
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      const [id] = next.splice(index, 1);
      next.splice(target, 0, id);
      return next;
    });
  }

  async function persist(step: 2 | 4) {
    if (!session) throw new Error("missing session");
    return saveInspectionSession({
      ...session,
      step,
      selected_ids: order,
      execution_order: order,
      plan_assignee: PLAN_ASSIGNEE,
    });
  }

  async function editPlan() {
    setBusy("approve");
    setError(null);
    try {
      const saved = await persist(2);
      rememberResume(saved.session_id, "plan");
      router.push("/dashboard");
    } catch {
      setBusy(null);
      setError("mode.error");
    }
  }

  async function approve() {
    if (!session || order.length === 0) return;
    setBusy("approve");
    setError(null);
    try {
      const saved = await persist(4);
      await submitInspectionSession(saved.session_id);
      rememberResume(saved.session_id, "track", true);
      router.push("/dashboard");
    } catch {
      setBusy(null);
      setError("mode.error");
    }
  }

  const circuits = items.filter((item) => item.asset_type === "circuit").length;
  const panels = items.filter((item) => item.queue === "inspection").length;
  const reviews = items.filter((item) => item.queue === "review").length;
  const progress = Math.round((reveal.done / STAGE_IDS.length) * 100);

  return (
    <div data-plan-page={view} data-plan-site={siteId} className="flex h-full min-h-0 flex-1 flex-col">
      {view === "choose" ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-1 py-8">
            <button type="button" onClick={() => router.push("/dashboard")} className="w-fit rounded-lg border border-black/10 bg-white px-3 py-1.5 text-sm font-medium text-ink">
              {t("mode.back")}
            </button>
            <div className="mt-8 text-center">
              <h1 className="text-3xl font-bold tracking-tight text-ink">{t("mode.title")}</h1>
              <p className="mt-2 text-sm text-muted">{siteName}</p>
            </div>
            {error ? <p className="mt-4 text-center text-sm text-red-700">{t(error)}</p> : null}
            <div className="mt-8 grid items-stretch gap-5 md:grid-cols-2">
              <ModeCard
                icon={<ClipboardIcon />}
                title={t("mode.manual")}
                body={t("mode.manualBody")}
                points={[t("mode.manual.b1"), t("mode.manual.b2"), t("mode.manual.b3"), t("mode.manual.b4")]}
                action={t("mode.manual.action")}
                disabled={busy !== null}
                variant="manual"
                onClick={() => void startManual()}
              />
              <ModeCard
                icon={<SparkIcon />}
                title={t("mode.ai")}
                body={t("mode.aiBody")}
                points={[t("mode.ai.b1"), t("mode.ai.b2"), t("mode.ai.b3"), t("mode.ai.b4")]}
                action={t("mode.ai.action")}
                disabled={busy !== null || catalog.length === 0}
                variant="ai"
                onClick={() => void startAi()}
              />
            </div>
          </div>
        </div>
      ) : null}

      {view === "generating" ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-1 py-8">
            <div className="text-center">
              <div className="ops-pulse-gold plan-spark mx-auto grid h-[4.5rem] w-[4.5rem] place-items-center rounded-2xl bg-amber/15 text-amber">
                <SparkIcon className="h-8 w-8" />
              </div>
              <h1 className="mt-5 text-3xl font-bold tracking-tight text-ink">{t("ai.generating")}</h1>
              <p className="mt-2 text-sm leading-6 text-muted">{t("ai.generatingBody")}</p>
              <p className="mt-1 text-sm text-ink">{siteName}</p>
            </div>
            <div className="mt-8 rounded-2xl border border-black/[0.06] bg-white p-5 shadow-sm shadow-black/[0.04]">
              <ol className="space-y-3">
                {STAGE_IDS.map((id, index) => {
                  const status = index < reveal.done ? "done" : index === reveal.active ? "active" : "waiting";
                  return (
                    <li key={id} data-plan-stage={id} data-stage-status={status} className="flex items-center gap-3">
                      <StageMark status={status} />
                      <span className={`text-sm ${status === "waiting" ? "text-muted" : "font-medium text-ink"}`}>{t(`ai.stage.${id}`)}</span>
                    </li>
                  );
                })}
              </ol>
              <div className="mt-5">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>{t("ai.progressLabel")}</span>
                  <span className="tabular-nums">{progress}%</span>
                </div>
                <div
                  className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress}
                  aria-label={t("ai.progressLabel")}
                  data-plan-progress={progress}
                >
                  <div className="h-full rounded-full bg-ink transition-[width] duration-300" style={{ width: `${progress}%` }} />
                </div>
              </div>
              {error ? (
                <div className="mt-5">
                  <p className="text-sm text-red-700">{t(error)}</p>
                  <button type="button" onClick={() => void startAi()} className="mt-3 w-full rounded-lg bg-ink px-4 py-3 text-sm font-medium text-white">{t("ai.retry")}</button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {view === "result" && session ? (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-5xl px-1 py-6" data-execution-order={order.join(",")}>
              <p className="text-sm text-muted">{siteName}</p>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-3xl font-bold tracking-tight text-ink">{t("ai.planTitle")}</h1>
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">{t("ai.ready")}</span>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label={t("ai.total")} value={items.length} />
                <Stat label={t("ai.circuits")} value={circuits} />
                <Stat label={t("ai.panels")} value={panels} />
                <Stat label={t("ai.review")} value={reviews} />
              </div>
              <details className="group mt-4 rounded-2xl border border-black/[0.06] bg-white shadow-sm shadow-black/[0.03]">
                <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
                  {t("ai.prepared")}
                </summary>
                <ol className="space-y-2 border-t border-black/[0.06] px-4 py-3">
                  {STAGE_IDS.map((id) => (
                    <li key={id} className="flex items-center gap-2 text-sm text-ink">
                      <StageMark status="done" />
                      {t(`ai.stage.${id}`)}
                    </li>
                  ))}
                </ol>
              </details>
              <section className="mt-4 rounded-2xl border border-black/[0.06] bg-white p-4 shadow-sm shadow-black/[0.03]">
                <h2 className="text-base font-bold text-ink">{t("ai.strategy")}</h2>
                <p className="mt-2 text-sm leading-6 text-ink">{t("ai.strategyBody")}</p>
                <p className="mt-2 text-sm leading-6 text-muted">{t("track.alarm")}</p>
              </section>
              <div className="mt-4 rounded-2xl border border-black/[0.06] bg-white p-4 shadow-sm shadow-black/[0.03]">
                <p className="text-sm font-medium text-ink">{t("plan.assignee")}</p>
                <p className="mt-2 text-sm text-ink">{PLAN_ASSIGNEE}</p>
              </div>
              <h2 className="mt-6 text-base font-bold text-ink">{t("ai.sequence")}</h2>
              {items.length === 0 ? <p className="mt-3 text-sm text-muted">{t("ai.empty")}</p> : null}
              <ol className="mt-3">
                {items.map((item, index) => {
                  const circuit = item.asset_type === "circuit";
                  const previous = index > 0 ? items[index - 1] : null;
                  const showPhase = !previous || (previous.queue === "urgent") !== (item.queue === "urgent");
                  const open = openId === item.scenario_id;
                  return (
                    <li key={item.scenario_id} data-plan-task={item.scenario_id} className="pb-3">
                      {showPhase ? <p className="mb-2 text-xs font-medium text-muted">{t(item.queue === "urgent" ? "ai.phase1" : "ai.phase2")}</p> : null}
                      <div className="flex gap-4">
                      <div className="flex w-11 shrink-0 flex-col items-center">
                        <span className="grid h-11 w-11 place-items-center rounded-full bg-ink text-base font-bold text-white">{index + 1}</span>
                        {index < items.length - 1 ? <span className="mt-1 w-px flex-1 bg-black/10" /> : null}
                      </div>
                      <article className={`min-w-0 flex-1 rounded-xl border bg-white shadow-sm shadow-black/[0.03] ${circuit ? "border-red-200" : "border-black/[0.06]"}`}>
                        <div className="flex items-center gap-3 px-4 py-3">
                          <button type="button" className="min-w-0 flex-1 text-left" aria-expanded={open} onClick={() => setOpenId(open ? null : item.scenario_id)}>
                            <p className="font-medium text-ink">
                              <span className="font-mono">{displayAssetId(item.asset_id)}</span>
                            </p>
                            <p className="mt-0.5 truncate text-sm text-muted">
                              {circuit ? t("plan.circuit") : t("plan.panel")} · {t(taskKey(item))}
                              {circuit ? ` · ${electricalAlarmLabels(item, t).join(" · ")}` : item.predicted_class ? ` · ${item.predicted_class}` : ""}
                            </p>
                          </button>
                          <div className="hidden items-center gap-1.5 sm:flex">
                            <SafetyStatusBadge grade={item.safety_grade} />
                            {item.queue === "urgent" ? <span className="inline-flex rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-red-800">{t("plan.immediate")}</span> : <InspectionPriorityBadge priority={item.inspection_priority} />}
                            {circuit ? null : <AnomalyTypeBadge predictedClass={item.predicted_class} />}
                          </div>
                          <div className="flex shrink-0 gap-1">
                            <button type="button" disabled={index === 0} onClick={() => move(index, -1)} className="rounded border border-black/10 px-2 py-1 text-xs font-medium disabled:opacity-40">{t("plan.moveEarlier")}</button>
                            <button type="button" disabled={index === items.length - 1} onClick={() => move(index, 1)} className="rounded border border-black/10 px-2 py-1 text-xs font-medium disabled:opacity-40">{t("plan.moveLater")}</button>
                            <button type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : item.scenario_id)} className="rounded border border-black/10 px-2 py-1 text-xs font-medium">{t("ai.openDetails")}</button>
                          </div>
                        </div>
                        {open ? <TaskDetails item={item} /> : null}
                      </article>
                      </div>
                    </li>
                  );
                })}
              </ol>
              {error ? <p className="mt-3 text-sm text-red-700">{t(error)}</p> : null}
            </div>
          </div>
          <div className="shrink-0 border-t border-black/[0.06] bg-[#f7f7f5] px-4 py-3">
            <div className="mx-auto flex w-full max-w-5xl flex-wrap justify-end gap-2">
              <button type="button" onClick={() => void editPlan()} disabled={busy !== null} className="rounded-lg border border-black/10 bg-white px-4 py-2.5 text-sm font-medium text-ink disabled:opacity-50">{t("ai.edit")}</button>
              <button type="button" onClick={() => void approve()} disabled={busy !== null || order.length === 0} className="rounded-lg bg-ink px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50">
                {busy === "approve" ? t("ai.approving") : t("ai.approve")}
              </button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

function ModeCard({
  icon,
  title,
  body,
  points,
  action,
  disabled,
  variant,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  points: string[];
  action: string;
  disabled: boolean;
  variant: "manual" | "ai";
  onClick: () => void;
}) {
  return (
    <section className="flex h-full flex-col rounded-2xl border border-black/[0.06] bg-white p-8 shadow-sm shadow-black/[0.04]">
      <div className={`grid h-12 w-12 place-items-center rounded-xl ${variant === "ai" ? "bg-amber/15 text-amber" : "bg-ink/[0.06] text-ink"}`}>
        {icon}
      </div>
      <h2 className="mt-6 text-xl font-bold text-ink">{title}</h2>
      <p className="mt-3 text-sm leading-6 text-muted">{body}</p>
      <ul className="mt-6 flex-1 space-y-3">
        {points.map((point) => (
          <li key={point} className="flex items-start gap-2.5 text-sm leading-5 text-ink">
            <MiniCheck />
            <span>{point}</span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={`mt-8 box-border h-12 w-full rounded-lg px-4 text-sm font-medium disabled:opacity-50 ${variant === "ai" ? "bg-ink text-white" : "border border-ink bg-white text-ink"}`}
      >
        {action}
      </button>
    </section>
  );
}

function TaskDetails({ item }: { item: WorklistItem }) {
  const { t } = useI18n();
  const circuit = item.asset_type === "circuit";
  const action = overviewActionLine(item, t) || item.recommended_action;
  const steps = operatorSteps(item, t);
  const guide = circuit ? null : pairGuide(item, t);
  const refs = circuit ? [] : literatureRefs(item, t);
  const notes = circuit ? evidenceLimitations(item, t, false) : datasetLines(item, t);
  return (
    <div className="space-y-3 border-t border-black/[0.06] px-4 py-3 text-sm text-ink">
      <div className="flex flex-wrap gap-1.5 sm:hidden">
        <SafetyStatusBadge grade={item.safety_grade} />
        {item.queue === "urgent" ? <span className="inline-flex rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-red-800">{t("plan.immediate")}</span> : <InspectionPriorityBadge priority={item.inspection_priority} />}
      </div>
      {circuit ? null : (
        <div>
          <p className="text-xs text-muted">{t("ai.candidates")}</p>
          <p className="mt-1">{item.candidate_set.length > 0 ? item.candidate_set.join(" / ") : cpLabel(item.cp_status, t)}</p>
          {item.top1_prob != null ? <p className="mt-1 text-muted">{t("ai.storedProb", { prob: formatConfidence(item.top1_prob) })}</p> : null}
        </div>
      )}
      <div>
        <p className="text-xs text-muted">{circuit ? t("plan.recommended") : t("plan.aiAction")}</p>
        <p className="mt-1">{action}</p>
        {steps.length > 0 ? (
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            {steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
        ) : null}
      </div>
      <div>
        <p className="text-xs text-muted">{t("ai.reason")}</p>
        <p className="mt-1">{t(reasonKey(item))}</p>
      </div>
      {guide ? (
        <div>
          <p>{guide.distinction}</p>
          {guide.review ? <p className="mt-1">{guide.review}</p> : null}
          <p className="mt-1 text-xs text-muted">{guide.source}</p>
        </div>
      ) : null}
      {notes.length > 0 ? (
        <ul className="space-y-1 text-xs text-muted">
          {notes.map((line) => <li key={line}>{line}</li>)}
        </ul>
      ) : null}
      {refs.length > 0 ? (
        <ul className="space-y-1 text-xs text-muted">
          {refs.map((ref, index) => <li key={`${ref.title}-${index}`}>{ref.title}</li>)}
        </ul>
      ) : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-black/[0.06] bg-white px-4 py-3 shadow-sm shadow-black/[0.03]">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-ink">{value}</p>
    </div>
  );
}
