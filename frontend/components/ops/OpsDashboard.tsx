"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AssetDetail } from "@/components/ops/AssetDetail";
import { InspectionFlow } from "@/components/ops/inspection/InspectionFlow";
import { TrackingAsset, TrackingHeader, TrackingManagement, useTrackingModel } from "@/components/ops/inspection/LiveTracking";
import { AiDiagnosticReview, RecommendedInspectionWorkflow } from "@/components/ops/SiteOverview";
import { InspectionWorklistPane } from "@/components/ops/PlanTabs";
import { WorklistSummaryChips } from "@/components/ops/WorklistBadges";
import { SiteMap } from "@/components/ops/SiteMap";
import type { InspectionRoute } from "@/components/ops/InspectionRoute";
import { useSiteWeather } from "@/components/ops/useSiteWeather";
import { getInspectionSession, getInspectionWorklist, listInspectionSessions, resetDemoOutcomes, saveInspectionSession } from "@/lib/api";
import { clearResume, isPlanned, newerCache, peekResume, type InspectionSession } from "@/lib/inspection-session";
import { formatStamp, useI18n } from "@/lib/i18n";
import { displayWeatherNumber } from "@/lib/weather-logic";
import { DEMO_SITES, SITE_SCENARIOS, type SiteId } from "@/lib/site-layout";
import type { InspectionQueue, InspectionWorklist, WorklistItem } from "@/lib/types";

function allItems(result: InspectionWorklist | null): WorklistItem[] {
  if (!result) return [];
  return [...result.urgent, ...result.inspection, ...result.review, ...result.excluded];
}

function approvedRoute(
  active: boolean,
  model: {
    demo: boolean;
    playback: boolean;
    playing: boolean;
    session: { execution_order?: string[] } | null;
    currentAsset: { scenario_id: string } | null;
    executionFor: (id: string) => { stage: string } | null;
    counts: { total: number };
  },
): InspectionRoute | null {
  if (!active || model.demo) return null;
  const order = model.session?.execution_order ?? [];
  if (order.length === 0) return null;
  const completedIds = order.filter((id) => model.executionFor(id)?.stage === "completed");
  const finished = model.counts.total > 0 && completedIds.length === order.length;
  return {
    order,
    currentId: finished ? null : model.currentAsset?.scenario_id ?? null,
    completedIds,
    animate: model.playback && model.playing && !finished,
    paused: model.playback && !model.playing && !finished,
  };
}

export function OpsDashboard() {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [siteId, setSiteId] = useState<SiteId>("daejeon-a");
  const [queueFilter, setQueueFilter] = useState<"all" | InspectionQueue>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
  const [result, setResult] = useState<InspectionWorklist | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flow, setFlow] = useState<
    | { screen: "plan"; session: InspectionSession }
    | { screen: "track"; mode: "live" | "demo"; session: InspectionSession | null; autostart?: boolean }
    | null
  >(null);
  const [loadedSite, setLoadedSite] = useState<SiteId | null>(null);
  const [pending, setPending] = useState<{ session: InspectionSession; screen: "plan" | "track"; autostart: boolean } | null>(null);
  const [sessions, setSessions] = useState<InspectionSession[]>([]);
  const [flowError, setFlowError] = useState<string | null>(null);
  const weather = useSiteWeather(siteId);

  const scenarioIds = SITE_SCENARIOS[siteId];
  const assets = useMemo(() => allItems(result), [result]);
  const selected = assets.find((asset) => asset.scenario_id === selectedId) ?? null;
  const siteName = DEMO_SITES.find((site) => site.id === siteId)?.name ?? siteId;

  const refreshWorklist = useCallback(() => {
    void getInspectionWorklist(scenarioIds)
      .then((next) => setResult(next))
      .catch(() => setError("dash.error.worklist"));
  }, [scenarioIds]);

  const load = useCallback(async () => {
    setError(null);
    setLoadedSite(null);
    try {
      const next = await getInspectionWorklist(scenarioIds);
      setResult(next);
      setSelectedId(null);
      setLoadedSite(siteId);
    } catch {
      setResult(null);
      setError("dash.error.worklist");
    }
  }, [scenarioIds, siteId]);

  const loadSessions = useCallback(() => {
    void listInspectionSessions(siteId)
      .then((payload) => setSessions(payload.sessions))
      .catch(() => setSessions([]));
  }, [siteId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions, flow]);

  function startInspection() {
    router.push(`/dashboard/plan?site=${siteId}`);
  }

  async function resetSimulation() {
    if (!window.confirm(t("reset.confirm"))) return;
    try {
      await resetDemoOutcomes();
      refreshWorklist();
      loadSessions();
    } catch {
      setError("reset.err");
    }
  }

  useEffect(() => {
    const resume = peekResume();
    if (!resume) return;
    let stop = false;
    void getInspectionSession(resume.sessionId)
      .then((session) => {
        if (stop) return;
        if (DEMO_SITES.some((site) => site.id === session.site_id)) setSiteId(session.site_id as SiteId);
        setPending({ session, screen: resume.screen, autostart: resume.autostart });
        clearResume();
      })
      .catch(() => {
        if (!stop) setFlowError("dash.error.session");
      });
    return () => {
      stop = true;
    };
  }, []);

  useEffect(() => {
    if (!pending || loadedSite !== pending.session.site_id) return;
    setFlow(
      pending.screen === "track"
        ? { screen: "track", mode: "live", session: pending.session, autostart: pending.autostart }
        : { screen: "plan", session: pending.session },
    );
    setPending(null);
  }, [pending, loadedSite]);

  function resumeInspection(sessionId: string) {
    const found = sessions.find((item) => item.session_id === sessionId);
    if (!found) return;
    const next = newerCache(found);
    if (isPlanned(next.status)) setFlow({ screen: "track", mode: "live", session: next });
    else setFlow({ screen: "plan", session: next });
    if (next.status === "active" && next !== found) {
      void saveInspectionSession(next).catch(() => setFlowError("dash.error.session"));
    }
  }

  const weatherView = {
    condition: t(`cond.${weather.condition}`),
    period: t(`period.${weather.period}`),
    conditionCode: weather.condition,
    periodCode: weather.period,
    temperatureC: displayWeatherNumber(weather.live?.temperatureC ?? null),
    humidity: displayWeatherNumber(weather.live?.humidity ?? null),
    windMs: displayWeatherNumber(weather.live?.windMs ?? null),
    rainfallMm: displayWeatherNumber(weather.live?.rainfallMm ?? null),
  };
  const planning = flow?.screen === "plan";
  const tracking = flow?.screen === "track";
  useEffect(() => {
    if (!tracking) return;
    document.documentElement.dataset.liveTracking = "true";
    return () => {
      delete document.documentElement.dataset.liveTracking;
    };
  }, [tracking]);
  const trackingModel = useTrackingModel({
    enabled: Boolean(tracking && result),
    mode: flow?.screen === "track" ? flow.mode : "live",
    plan: flow?.screen === "track" ? flow.session : null,
    result,
    siteName,
    autostart: flow?.screen === "track" ? Boolean(flow.autostart) : false,
  });

  return (
    <div
      data-tracking-scroll={tracking ? "page" : undefined}
      className={tracking ? "flex h-full min-h-0 w-full flex-col overflow-x-hidden overflow-y-auto" : "flex h-full min-h-0 flex-col gap-2"}
    >
      <div className={tracking ? "mx-auto flex w-full max-w-[1600px] flex-col gap-2 px-4 sm:px-5" : "contents"}>
      {tracking && result ? (
        <TrackingHeader
          model={trackingModel}
          onExit={() => {
            setFlow(null);
            refreshWorklist();
            loadSessions();
          }}
        />
      ) : null}
      <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-black/[0.06] bg-white px-4 py-2.5 ${flow ? "hidden" : ""}`}>
        <div className="flex flex-wrap items-center gap-1">
          {DEMO_SITES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSiteId(item.id);
                setResult(null);
                setSelectedId(null);
                setFocusNonce(0);
                setQueueFilter("all");
                setFlow(null);
              }}
              title={item.note}
              aria-pressed={siteId === item.id}
              className={`rounded px-3 py-1.5 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber ${
                siteId === item.id ? "bg-ink text-white" : "text-ink hover:bg-black/[0.04]"
              }`}
            >
              {item.name}
            </button>
          ))}
        </div>
        <WorklistSummaryChips summary={result?.summary} />
        <button
          type="button"
          onClick={() => void resetSimulation()}
          className="ml-auto rounded-full px-3 py-1.5 text-[14px] font-medium text-ink ring-1 ring-black/10"
        >
          {t("reset.button")}
        </button>
      </div>

      {flowError ? <p className="rounded-xl border border-black/[0.06] bg-white px-4 py-3 text-sm text-muted">{t(flowError)}</p> : null}
      {error && !flow ? (
        <p className="rounded-xl border border-black/[0.06] bg-white px-4 py-3 text-sm text-muted">{t(error)}</p>
      ) : null}
      <div className={`grid gap-3 ${planning || (error && !tracking) ? "hidden" : ""} ${tracking ? "h-[clamp(460px,calc(100dvh-28rem),500px)] shrink-0 grid-cols-1 lg:grid-cols-[minmax(0,65fr)_minmax(16rem,35fr)]" : "min-h-0 flex-1 lg:grid-cols-[minmax(0,6.5fr)_minmax(24rem,3.2fr)]"}`}>
        <section className={`flex flex-col overflow-hidden ${tracking ? "h-full min-h-0" : "min-h-[22rem] lg:min-h-0"}`}>
          <SiteMap
            siteId={siteId}
            assets={assets}
            selectedId={tracking ? trackingModel.focusId : selectedId}
            focusNonce={tracking ? 0 : focusNonce}
            route={approvedRoute(Boolean(tracking), trackingModel)}
            onSelect={(id) => {
              if (tracking) return;
              setSelectedId(id);
              setFocusNonce((value) => value + 1);
            }}
            weather={weather}
            activePanelId={tracking ? trackingModel.activePanelId : null}
            activeCircuitId={tracking ? trackingModel.activeCircuitId : null}
            inspectionMode={tracking ? trackingModel.inspectionMode : null}
            motionPaused={tracking ? trackingModel.motionPaused : false}
          />
        </section>
        <section className={`flex min-h-0 flex-col gap-2 ${tracking ? "h-full overflow-hidden" : selected ? "overflow-hidden" : "overflow-y-auto"}`}>
          {tracking && result ? (
            <TrackingAsset model={trackingModel} />
          ) : selected ? (
            <AssetDetail
              siteId={siteId}
              asset={selected}
              onBack={() => setSelectedId(null)}
              onConfirmed={refreshWorklist}
              onStatusSaved={refreshWorklist}
            />
          ) : (
            <>
              <InspectionWorklistPane
                result={result}
                filter={queueFilter}
                onFilter={setQueueFilter}
                selectedId={selectedId}
                onSelect={(id) => setSelectedId(id)}
                onStatusSaved={refreshWorklist}
                onStartInspection={() => void startInspection()}
                resumeSessions={sessions.map((item) => ({
                  id: item.session_id,
                  label: isPlanned(item.status)
                    ? t("plan.submittedLabel", { time: formatStamp(item.updated_at, lang) })
                    : t("plan.stepLabel", { step: item.step, time: formatStamp(item.updated_at, lang) }),
                }))}
                onResumeInspection={resumeInspection}
                onPlayDemo={() => result && setFlow({ screen: "track", mode: "demo", session: null })}
                startDisabled={result == null}
              />
              <RecommendedInspectionWorkflow result={result} onSelect={(id) => setSelectedId(id)} />
              <AiDiagnosticReview result={result} onSelect={(id) => setSelectedId(id)} />
            </>
          )}
        </section>
      </div>
      {tracking && result ? (
        <TrackingManagement
          model={trackingModel}
          onOpenDraft={(session) => {
            if (DEMO_SITES.some((site) => site.id === session.site_id)) setSiteId(session.site_id as SiteId);
            setFlow({ screen: "plan", session });
          }}
        />
      ) : null}
      {planning && result && flow.session ? (
        <InspectionFlow
          siteName={siteName}
          result={result}
          weather={weatherView}
          initialSession={flow.session}
          onExit={() => {
            setFlow(null);
            refreshWorklist();
            loadSessions();
          }}
          onPlanned={(session) => setFlow({ screen: "track", mode: "live", session })}
        />
      ) : null}
      </div>
    </div>
  );
}
