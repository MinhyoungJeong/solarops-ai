"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ThermalPreview } from "@/components/ThermalPreview";
import {
  AnomalyTypeBadge,
  InspectionPriorityBadge,
  SafetyStatusBadge,
} from "@/components/ops/WorklistBadges";
import { saveInspectionSession, submitInspectionSession } from "@/lib/api";
import {
  candidateGuides,
  datasetLines,
  electricalAlarmLabels,
  evidenceLimitations,
  literatureRefs,
  operatorSteps,
  overviewActionLine,
  pairGuide,
  storedModelMessage,
} from "@/lib/asset-detail-copy";
import { formatConfidence } from "@/lib/format";
import {
  cacheSession,
  emptyInstruction,
  touchSession,
  type InspectionSession,
  type PlanInstruction,
  type SessionFocus,
  type UrgentResponse,
} from "@/lib/inspection-session";
import { useI18n } from "@/lib/i18n";
import { cpLabel } from "@/lib/ops-labels";
import { displayAssetId } from "@/lib/site-layout";
import { displayWeatherNumber } from "@/lib/weather-logic";
import type { InspectionWorklist, WorklistItem } from "@/lib/types";

const STEP_KEYS = ["plan.step1", "plan.step2", "plan.step3", "plan.step4"] as const;
const RESPONSES: { id: UrgentResponse; label: string }[] = [
  { id: "needed", label: "plan.response.needed" },
  { id: "handed_off", label: "plan.response.handed" },
  { id: "recorded", label: "plan.response.recorded" },
];

type WeatherView = {
  condition: string;
  period: string;
  temperatureC: number | null;
  humidity: number | null;
  windMs: number | null;
  rainfallMm: number | null;
};

function clamp(index: number, length: number) {
  if (length <= 0) return 0;
  return Math.max(0, Math.min(length - 1, index));
}

function measure(value: number | null, digits: string) {
  const usable = displayWeatherNumber(value);
  if (usable == null) return "N/A";
  return `${usable}${digits}`;
}

export function InspectionFlow({
  siteName,
  result,
  weather,
  initialSession,
  onExit,
  onPlanned,
}: {
  siteName: string;
  result: InspectionWorklist;
  weather: WeatherView;
  initialSession: InspectionSession;
  onExit: () => void;
  onPlanned: (session: InspectionSession) => void;
}) {
  const { t } = useI18n();
  const [session, setSession] = useState(initialSession);
  const [visualStep, setVisualStep] = useState<1 | 2 | 3 | 4>(initialSession.step ?? 1);
  const [motion, setMotion] = useState<"show" | "leave" | "enter">("show");
  const [dir, setDir] = useState<1 | -1>(1);
  const [focus, setFocus] = useState<SessionFocus>(initialSession.focus ?? "inspection");
  const [assetIndex, setAssetIndex] = useState(initialSession.asset_index ?? 0);
  const [reviewIndex, setReviewIndex] = useState(initialSession.review_index ?? 0);
  const [returnToReview, setReturnToReview] = useState(initialSession.return_to_review ?? false);
  const [urgentResponses, setUrgentResponses] = useState(initialSession.urgent_responses ?? {});
  const [drafts] = useState(initialSession.drafts ?? {});
  const [selectedIds, setSelectedIds] = useState<string[]>(initialSession.selected_ids ?? []);
  const [planAssignee] = useState(initialSession.plan_assignee ?? "");
  const [instructions, setInstructions] = useState<Record<string, PlanInstruction>>(initialSession.instructions ?? {});
  const [instructionIndex, setInstructionIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reduce = useRef(false);
  const savedSignature = useRef<string | null>(null);

  const inspection = result.inspection;
  const review = result.review;
  const urgent = result.urgent;
  const activeList = focus === "review" ? review : inspection;
  const activeIndex = clamp(focus === "review" ? reviewIndex : assetIndex, activeList.length);
  const asset = activeList[activeIndex] ?? null;
  const selectable = [...inspection, ...review];
  const selectedItems = selectable.filter((item) => selectedIds.includes(item.scenario_id));
  const instructionAsset = selectedItems[clamp(instructionIndex, selectedItems.length)] ?? null;

  useEffect(() => {
    reduce.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const signature = JSON.stringify({
    visualStep,
    focus,
    assetIndex,
    reviewIndex,
    returnToReview,
    urgentResponses,
    selectedIds,
    planAssignee,
    instructions,
  });

  useEffect(() => {
    if (session.status !== "active") return;
    if (savedSignature.current === null || savedSignature.current === signature) {
      savedSignature.current = signature;
      return;
    }
    savedSignature.current = signature;
    const next = touchSession(session, {
      step: visualStep,
      focus,
      asset_index: assetIndex,
      review_index: reviewIndex,
      return_to_review: returnToReview,
      urgent_responses: urgentResponses,
      drafts,
      selected_ids: selectedIds,
      plan_assignee: planAssignee,
      instructions,
    });
    setSession(next);
    cacheSession(next);
    const timer = window.setTimeout(() => {
      void saveInspectionSession(next).catch(() => setError("plan.err.save"));
    }, 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  function animateTo(next: 1 | 2 | 3 | 4) {
    if (next === visualStep) return;
    const direction: 1 | -1 = next > visualStep ? 1 : -1;
    if (reduce.current) {
      setVisualStep(next);
      return;
    }
    setDir(direction);
    setMotion("leave");
    window.setTimeout(() => {
      setVisualStep(next);
      setMotion("enter");
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => setMotion("show"));
      });
    }, 250);
  }

  function snapshot(step: 1 | 2 | 3 | 4 = visualStep): InspectionSession {
    return touchSession(session, {
      step,
      focus,
      asset_index: assetIndex,
      review_index: reviewIndex,
      return_to_review: returnToReview,
      urgent_responses: urgentResponses,
      drafts,
      selected_ids: selectedIds,
      plan_assignee: planAssignee,
      instructions,
    });
  }

  async function saveAndExit() {
    setBusy(true);
    setError(null);
    try {
      const next = snapshot();
      setSession(next);
      cacheSession(next);
      await saveInspectionSession(next);
      onExit();
    } catch {
      setError("plan.err.save");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (selectedIds.length === 0) {
      setError("plan.err.select");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = snapshot(4);
      setSession(next);
      cacheSession(next);
      await saveInspectionSession(next);
      const planned = await submitInspectionSession(session.session_id);
      onPlanned(planned);
    } catch {
      setError("plan.err.submit");
    } finally {
      setBusy(false);
    }
  }

  function toggleSelected(scenarioId: string) {
    setSelectedIds((current) =>
      current.includes(scenarioId) ? current.filter((id) => id !== scenarioId) : [...current, scenarioId],
    );
  }

  const offset =
    motion === "show"
      ? "translate-x-0 opacity-100"
      : motion === "leave"
        ? dir > 0
          ? "-translate-x-4 opacity-0"
          : "translate-x-4 opacity-0"
        : dir > 0
          ? "translate-x-4 opacity-0"
          : "-translate-x-4 opacity-0";

  const forwardLabel = returnToReview ? t("plan.saveReview") : visualStep === 3 ? t("plan.review") : t("plan.next");

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col gap-3" data-inspection-view="plan" data-step={visualStep}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] uppercase tracking-wide text-muted">{t("plan.kicker")}</p>
          <h2 className="text-lg font-medium text-ink">{t("plan.title")}</h2>
          <p className="text-sm text-muted">{siteName}</p>
        </div>
        <div className="flex flex-wrap gap-1">
          <button type="button" onClick={onExit} className="rounded border border-black/10 px-3 py-1.5 text-sm text-ink">
            {t("plan.back")}
          </button>
          <button type="button" disabled={busy} onClick={() => void saveAndExit()} className="rounded bg-ink px-3 py-1.5 text-sm text-white disabled:opacity-50">
            {t("plan.saveExit")}
          </button>
        </div>
      </div>
      {error ? <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{t(error)}</p> : null}
      <ol className="flex flex-wrap gap-2">
        {STEP_KEYS.map((key, index) => {
          const label = t(key);
          const number = index + 1;
          const state = number < visualStep ? "done" : number === visualStep ? "current" : "future";
          return (
            <li
              key={label}
              aria-current={state === "current" ? "step" : undefined}
              className={`rounded-full px-3 py-1 text-xs ${
                state === "current" ? "bg-ink text-white" : state === "done" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-400"
              }`}
            >
              {state === "done" ? "✓ " : `${number} `}
              {label}
            </li>
          );
        })}
      </ol>
      <div className={`min-h-0 flex-1 overflow-y-auto ${motion === "enter" ? "" : "transition duration-[250ms] ease-out motion-reduce:transition-none"} ${offset}`}>
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(16rem,30%)_minmax(0,1fr)]">
          <StepGuide step={visualStep} />
          <div className="rounded-lg border border-black/[0.06] bg-white p-4">
          {visualStep === 1 ? (
            <SafetyStep
              siteName={siteName}
              startedAt={session.started_at}
              weather={weather}
              urgent={urgent}
              inspectionCount={inspection.length}
              reviewCount={review.length}
              responses={urgentResponses}
              onResponse={(id, value) => setUrgentResponses((current) => ({ ...current, [id]: value }))}
            />
          ) : null}
          {visualStep === 2 && asset ? (
            <PanelStep
              asset={asset}
              index={activeIndex}
              total={activeList.length}
              focus={focus}
              inspectionCount={inspection.length}
              reviewCount={review.length}
              included={selectedIds.includes(asset.scenario_id)}
              onToggle={() => toggleSelected(asset.scenario_id)}
              onFocus={(next) => setFocus(next)}
              onMove={(delta) => {
                const next = clamp(activeIndex + delta, activeList.length);
                if (focus === "review") setReviewIndex(next);
                else setAssetIndex(next);
              }}
            />
          ) : null}
          {visualStep === 2 && !asset ? <p className="text-sm text-muted">{t("plan.emptyList")}</p> : null}
          {visualStep === 3 ? (
            <InstructionStep
              asset={instructionAsset}
              index={clamp(instructionIndex, selectedItems.length)}
              total={selectedItems.length}
              instruction={instructionAsset ? instructions[instructionAsset.scenario_id] ?? emptyInstruction() : emptyInstruction()}
              onInstruction={(patch) => {
                if (!instructionAsset) return;
                setInstructions((current) => ({
                  ...current,
                  [instructionAsset.scenario_id]: { ...(current[instructionAsset.scenario_id] ?? emptyInstruction()), ...patch },
                }));
              }}
              onMove={(delta) => setInstructionIndex(clamp(instructionIndex + delta, selectedItems.length))}
            />
          ) : null}
          {visualStep === 4 ? (
            <ReviewStep
              siteName={siteName}
              startedAt={session.started_at}
              weather={weather}
              urgent={urgent}
              responses={urgentResponses}
              assignee={planAssignee}
              items={selectedItems}
              instructions={instructions}
              onEdit={(step) => {
                setReturnToReview(true);
                animateTo(step);
              }}
            />
          ) : null}
          <div className="mt-4 flex items-center justify-between gap-2">
            <div>
              {visualStep > 1 ? (
                <button
                  type="button"
                  onClick={() => animateTo((visualStep - 1) as 1 | 2 | 3 | 4)}
                  className="rounded border border-black/10 px-3 py-1.5 text-sm"
                >
                  {t("plan.backShort")}
                </button>
              ) : null}
            </div>
            {visualStep < 4 ? (
              <button
                type="button"
                onClick={() => {
                  const next = (returnToReview ? 4 : visualStep + 1) as 1 | 2 | 3 | 4;
                  setReturnToReview(false);
                  animateTo(next);
                }}
                className="rounded bg-ink px-3 py-1.5 text-sm text-white"
              >
                {forwardLabel}
              </button>
            ) : (
              <button type="button" disabled={busy} onClick={() => void submit()} className="rounded bg-ink px-3 py-1.5 text-sm text-white disabled:opacity-50">
                {t("plan.submit")}
              </button>
            )}
          </div>
          {visualStep === 4 ? <p className="mt-3 text-xs text-muted">{t("plan.note")}</p> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

const GUIDE_TASKS = [
  ["plan.s1.t1", "plan.s1.t2", "plan.s1.t3"],
  ["plan.s2.t1", "plan.s2.t2", "plan.s2.t3", "plan.s2.t4"],
  ["plan.s3.t1", "plan.s3.t2", "plan.s3.t3"],
  ["plan.s4.t1", "plan.s4.t2", "plan.s4.t3", "plan.s4.t4"],
];

function StepGuide({ step }: { step: 1 | 2 | 3 | 4 }) {
  const { t } = useI18n();
  const tasks = GUIDE_TASKS[step - 1];
  return (
    <aside className="rounded-lg border border-black/[0.06] bg-white p-4">
      <p className="text-xs font-medium tracking-wide text-muted">{t("plan.step", { step })}</p>
      <h3 className="mt-2 text-xl font-semibold leading-snug text-ink">{t(`plan.s${step}.title`)}</h3>
      <p className="mt-2 text-sm leading-6 text-muted">{t(`plan.s${step}.body`)}</p>
      <p className="mt-4 text-xs font-medium uppercase tracking-wide text-ink">{t("plan.thisStep")}</p>
      <ol className="mt-2 space-y-2">
        {tasks.map((task, index) => (
          <li key={task} className="flex items-start gap-2 text-sm leading-5 text-ink">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink text-[11px] font-medium text-white" aria-hidden>
              {index + 1}
            </span>
            {t(task)}
          </li>
        ))}
      </ol>
    </aside>
  );
}

function Group({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-md border border-black/[0.06] p-3">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-[11px] font-medium uppercase tracking-wide text-muted">{title}</h3>
        {action}
      </div>
      <div className="mt-2 space-y-2">{children}</div>
    </section>
  );
}

function SafetyStep({
  siteName,
  startedAt,
  weather,
  urgent,
  inspectionCount,
  reviewCount,
  responses,
  onResponse,
}: {
  siteName: string;
  startedAt: string | null;
  weather: WeatherView;
  urgent: WorklistItem[];
  inspectionCount: number;
  reviewCount: number;
  responses: Record<string, UrgentResponse>;
  onResponse: (scenarioId: string, value: UrgentResponse) => void;
}) {
  const { t, lang } = useI18n();
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Group title={t("plan.site")}>
          <p className="text-base font-medium text-ink">{siteName}</p>
          <p className="text-sm text-muted">{startedAt ? new Date(startedAt).toLocaleString(lang === "ko" ? "ko-KR" : "en-US") : "—"}</p>
        </Group>
        <Group title={t("plan.weather")}>
          <p className="text-sm text-ink">{weather.condition} · {weather.period}</p>
          <p className="text-sm text-ink">
            {measure(weather.temperatureC, "°C")} · {measure(weather.humidity, "%")} · {measure(weather.windMs, " m/s")} · {measure(weather.rainfallMm, " mm")}
          </p>
        </Group>
      </div>
      <Group title={t("plan.summary")}>
        <p className="text-sm text-ink">{t("plan.counts", { urgent: urgent.length, inspection: inspectionCount, review: reviewCount })}</p>
      </Group>
      <Group title={t("plan.urgent")}>
        {urgent.length > 0 ? (
          <p className="text-sm text-red-800">{t("plan.urgentOpen")}</p>
        ) : (
          <p className="text-sm text-muted">{t("plan.urgentNone")}</p>
        )}
        <ul className="space-y-2">
          {urgent.map((item) => (
            <li key={item.scenario_id} className="rounded-md border border-black/[0.06] bg-white p-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{displayAssetId(item.asset_id)}</span>
                <span className="text-xs text-muted">{item.asset_type === "circuit" ? t("plan.circuit") : t("plan.panel")}</span>
                <SafetyStatusBadge grade={item.safety_grade} />
              </div>
              <p className="mt-1 text-sm text-ink">{overviewActionLine(item, t) || item.recommended_action}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {RESPONSES.map((response) => (
                  <button
                    key={response.id}
                    type="button"
                    aria-pressed={responses[item.scenario_id] === response.id}
                    onClick={() => onResponse(item.scenario_id, response.id)}
                    className={`rounded px-2 py-1 text-xs ${responses[item.scenario_id] === response.id ? "bg-ink text-white" : "bg-slate-100 text-ink"}`}
                  >
                    {t(response.label)}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </Group>
    </div>
  );
}

function PanelStep({
  asset,
  index,
  total,
  focus,
  inspectionCount,
  reviewCount,
  included,
  onToggle,
  onFocus,
  onMove,
}: {
  asset: WorklistItem;
  index: number;
  total: number;
  focus: SessionFocus;
  inspectionCount: number;
  reviewCount: number;
  included: boolean;
  onToggle: () => void;
  onFocus: (focus: SessionFocus) => void;
  onMove: (delta: number) => void;
}) {
  const { t } = useI18n();
  const guides = candidateGuides(asset, t);
  const pair = pairGuide(asset, t);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1">
        <button type="button" onClick={() => onFocus("inspection")} className={`rounded px-2 py-1 text-xs ${focus === "inspection" ? "bg-ink text-white" : "bg-slate-100"}`}>
          {t("overview.order")} {inspectionCount}
        </button>
        <button type="button" onClick={() => onFocus("review")} className={`rounded px-2 py-1 text-xs ${focus === "review" ? "bg-ink text-white" : "bg-slate-100"}`}>
          {t("overview.diagnostic")} {reviewCount}
        </button>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-muted">{t("plan.assetIndex", { index: index + 1, total })}</p>
          <h3 className="mt-1 text-lg font-semibold text-ink">{displayAssetId(asset.asset_id)}</h3>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={included} onChange={onToggle} aria-label={`${t("plan.include")} ${displayAssetId(asset.asset_id)}`} />
          {t("plan.include")}
        </label>
      </div>
      <div className="grid items-start gap-3 sm:grid-cols-[auto_minmax(0,1fr)]">
        {asset.thermal_image_url ? <ThermalPreview imageUrl={asset.thermal_image_url} label={displayAssetId(asset.asset_id)} compact /> : null}
        <Group title={t("plan.ai")}>
          <div className="flex flex-wrap items-center gap-2">
            <SafetyStatusBadge grade={asset.safety_grade} />
            <InspectionPriorityBadge priority={asset.inspection_priority} />
            <AnomalyTypeBadge predictedClass={asset.predicted_class} />
            <span className="text-xs text-muted">{asset.rank == null ? t("grade.review") : t("overview.rank", { rank: asset.rank })}</span>
          </div>
          <p className="text-sm text-ink">{cpLabel(asset.cp_status, t)} · {asset.candidate_set.join(" / ")} · {formatConfidence(asset.top1_prob)}</p>
          {electricalAlarmLabels(asset, t).length > 0 ? <p className="text-sm">{electricalAlarmLabels(asset, t).join(" · ")}</p> : null}
        </Group>
      </div>
      <Group title={t("plan.recommended")}>
        <p className="text-sm text-ink">{overviewActionLine(asset, t) || asset.recommended_action}</p>
        {asset.cp_status === "top2" && pair ? (
          <div className="space-y-1 text-sm">
            {pair.features.map((feature) => (
              <p key={feature.className}><span className="font-medium">{feature.className}.</span> {feature.text}</p>
            ))}
            <p>{pair.distinction}</p>
            {pair.review ? <p className="text-xs text-amber-950">{t("plan.reviewNeeded", { text: pair.review })}</p> : null}
          </div>
        ) : null}
        {asset.cp_status === "uncertain" ? <p className="text-sm">{storedModelMessage(asset) ?? t("plan.uncertainFallback")}</p> : null}
        {asset.cp_status === "top2" && !pair ? <p className="text-sm text-muted">{t("plan.noPair")}</p> : null}
        <ul className="list-disc space-y-1 pl-4 text-sm">
          {guides.map((guide) => (
            <li key={guide.className}>{guide.className}{guide.action ? ` · ${guide.action}` : ""}</li>
          ))}
          {operatorSteps(asset, t).map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ul>
      </Group>
      <details className="rounded-md bg-card px-3 py-2 text-sm">
        <summary className="cursor-pointer font-medium">{t("plan.evidence")}</summary>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          {datasetLines(asset, t).map((line) => <li key={line}>{line}</li>)}
          {evidenceLimitations(asset, t).map((line) => <li key={line}>{line}</li>)}
          {literatureRefs(asset, t).map((ref) => <li key={`${ref.title}-${ref.detail}`}>{ref.title}. {ref.detail}</li>)}
        </ul>
      </details>
      <div className="flex gap-2">
        <button type="button" onClick={() => onMove(-1)} className="rounded border border-black/10 px-2.5 py-1 text-xs">{t("plan.prev")}</button>
        <button type="button" onClick={() => onMove(1)} className="rounded border border-black/10 px-2.5 py-1 text-xs">{t("plan.nextAsset")}</button>
      </div>
    </div>
  );
}

function InstructionStep({
  asset,
  index,
  total,
  instruction,
  onInstruction,
  onMove,
}: {
  asset: WorklistItem | null;
  index: number;
  total: number;
  instruction: PlanInstruction;
  onInstruction: (patch: Partial<PlanInstruction>) => void;
  onMove: (delta: number) => void;
}) {
  const { t } = useI18n();
  if (!asset) return <p className="text-sm text-muted">{t("plan.pickFirst")}</p>;
  return (
    <div className="space-y-3">
      <div>
        <p className="text-xs font-medium text-muted">{t("plan.assetIndex", { index: index + 1, total })}</p>
        <h3 className="mt-1 text-lg font-semibold text-ink">{displayAssetId(asset.asset_id)}</h3>
      </div>
      <Group title={t("plan.aiAction")}>
        <p className="text-sm text-ink">{overviewActionLine(asset, t) || asset.recommended_action}</p>
      </Group>
      <label className="block max-w-xl text-sm">
        <span className="font-medium text-ink">{t("plan.request")}</span>
        <textarea
          value={instruction.request_note}
          onChange={(event) => onInstruction({ request_note: event.target.value })}
          className="mt-1 w-full rounded border border-black/10 px-2 py-1.5 text-sm"
          rows={4}
          aria-label={t("plan.request")}
        />
      </label>
      {instruction.manager_note ? (
        <div className="max-w-xl rounded-md bg-card px-3 py-2 text-sm">
          <p className="text-xs font-medium text-muted">{t("plan.savedNote")}</p>
          <p className="mt-1 text-ink">{instruction.manager_note}</p>
        </div>
      ) : null}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={instruction.extra_check} onChange={(event) => onInstruction({ extra_check: event.target.checked })} />
        {t("plan.extra")}
      </label>
      <div className="flex gap-2">
        <button type="button" onClick={() => onMove(-1)} className="rounded border border-black/10 px-2.5 py-1 text-xs">{t("plan.prev")}</button>
        <button type="button" onClick={() => onMove(1)} className="rounded border border-black/10 px-2.5 py-1 text-xs">{t("plan.nextAsset")}</button>
      </div>
    </div>
  );
}

function ReviewStep({
  siteName,
  startedAt,
  weather,
  urgent,
  responses,
  assignee,
  items,
  instructions,
  onEdit,
}: {
  siteName: string;
  startedAt: string | null;
  weather: WeatherView;
  urgent: WorklistItem[];
  responses: Record<string, UrgentResponse>;
  assignee: string;
  items: WorklistItem[];
  instructions: Record<string, PlanInstruction>;
  onEdit: (step: 1 | 2 | 3) => void;
}) {
  const { t, lang } = useI18n();
  return (
    <div className="space-y-3 text-sm">
      <Group
        title={t("plan.safetyBlock")}
        action={<button type="button" onClick={() => onEdit(1)} className="rounded border border-black/10 px-2 py-1 text-xs">{t("plan.edit")}</button>}
      >
        <p className="font-medium text-ink">{siteName}</p>
        <p className="text-muted">{startedAt ? new Date(startedAt).toLocaleString(lang === "ko" ? "ko-KR" : "en-US") : "—"}</p>
        <p>{weather.condition} · {weather.period} · {measure(weather.temperatureC, "°C")}</p>
        <p>{t("plan.urgentLine", { count: urgent.length, answered: urgent.filter((item) => responses[item.scenario_id]).length })}</p>
        {assignee ? <p className="text-muted">{t("plan.savedAssignee", { name: assignee })}</p> : null}
      </Group>
      <Group
        title={t("plan.selected", { count: items.length })}
        action={<button type="button" onClick={() => onEdit(2)} className="rounded border border-black/10 px-2 py-1 text-xs">{t("plan.edit")}</button>}
      >
        {items.length === 0 ? <p className="text-muted">{t("plan.noneSelected")}</p> : null}
        <ul className="space-y-2">
          {items.map((item) => {
            const instruction = instructions[item.scenario_id] ?? emptyInstruction();
            return (
              <li key={item.scenario_id} className="rounded-md border border-black/[0.06] bg-white p-2">
                <p className="font-medium text-ink">{displayAssetId(item.asset_id)} · {item.rank == null ? t("grade.review") : t("overview.rank", { rank: item.rank })}</p>
                <p className="mt-1 text-xs text-muted">{t("plan.aiAction")}</p>
                <p>{overviewActionLine(item, t) || item.recommended_action}</p>
                <p className="mt-2 text-xs text-muted">{t("plan.request")}</p>
                <p>{instruction.request_note || t("plan.noRequest")}</p>
                {instruction.extra_check ? <p className="mt-1">{t("plan.extra")}</p> : null}
                {instruction.manager_note ? <p className="mt-1 text-muted">{instruction.manager_note}</p> : null}
              </li>
            );
          })}
        </ul>
        <button type="button" onClick={() => onEdit(3)} className="rounded border border-black/10 px-2 py-1 text-xs">{t("plan.editInstructions")}</button>
      </Group>
    </div>
  );
}
