"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AssetDetail } from "@/components/ops/AssetDetail";
import { PlanTabs } from "@/components/ops/PlanTabs";
import { SiteMap } from "@/components/ops/SiteMap";
import { getPanel, optimizeSafetyInspection } from "@/lib/api";
import {
  DEMO_SITES,
  DEMO_THERMAL_LINKS,
  SITE_SCENARIOS,
  type GradeFilter,
  type SiteId,
} from "@/lib/site-layout";
import type { PanelDetail, SafetyOptimizeAsset, SafetyOptimizeResult } from "@/lib/types";

const PRESETS = [90, 180];

function uniqueAssets(result: SafetyOptimizeResult | null) {
  const map = new Map<string, SafetyOptimizeAsset>();
  if (!result) return [];
  for (const list of [
    result.selected_assets,
    result.urgent_review,
    result.diagnostic_review,
    result.needs_review,
    result.excluded_assets,
  ]) {
    for (const asset of list) {
      if (!map.has(asset.scenario_id)) map.set(asset.scenario_id, asset);
    }
  }
  return Array.from(map.values());
}

function hasThermal(asset: SafetyOptimizeAsset) {
  return Boolean(DEMO_THERMAL_LINKS[asset.scenario_id]);
}

function pickDefault(assets: SafetyOptimizeAsset[]) {
  return (
    assets.find((asset) => hasThermal(asset) && asset.in_inspection_plan) ??
    assets.find((asset) => hasThermal(asset) && asset.asset_type === "panel") ??
    assets.find((asset) => hasThermal(asset)) ??
    null
  );
}

export function OpsDashboard() {
  const [siteId, setSiteId] = useState<SiteId>("daejeon-a");
  const [minutes, setMinutes] = useState(180);
  const [filter, setFilter] = useState<GradeFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
  const [result, setResult] = useState<SafetyOptimizeResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<PanelDetail | null>(null);
  const [panelError, setPanelError] = useState(false);
  const [methodOpen, setMethodOpen] = useState(false);

  const scenarioIds = SITE_SCENARIOS[siteId];
  const assets = useMemo(() => uniqueAssets(result), [result]);
  const selected = assets.find((asset) => asset.scenario_id === selectedId) ?? null;

  const selectAsset = (id: string) => {
    setSelectedId(id);
    setFocusNonce((value) => value + 1);
  };

  const runOptimize = useCallback(async () => {
    setPending(true);
    setError(null);
    try {
      const next = await optimizeSafetyInspection(minutes, scenarioIds);
      setResult(next);
      const merged = uniqueAssets(next);
      setSelectedId((current) =>
        current && merged.some((asset) => asset.scenario_id === current)
          ? current
          : pickDefault(merged)?.scenario_id ?? null,
      );
    } catch {
      setResult(null);
      setError("안전 최적화 API에 연결하지 못했습니다.");
    } finally {
      setPending(false);
    }
  }, [minutes, scenarioIds]);

  useEffect(() => {
    void runOptimize();
  }, [runOptimize]);

  useEffect(() => {
    if (!selectedId || !DEMO_THERMAL_LINKS[selectedId]) {
      setPanel(null);
      setPanelError(false);
      return;
    }
    let cancelled = false;
    setPanel(null);
    setPanelError(false);
    getPanel(DEMO_THERMAL_LINKS[selectedId].galleryPanelId)
      .then((detail) => {
        if (cancelled) return;
        setPanel(detail);
        setPanelError(!detail);
      })
      .catch(() => {
        if (!cancelled) setPanelError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const used = result?.total_assumed_inspection_minutes ?? 0;
  const available = result?.available_minutes ?? minutes;
  const usage = available > 0 ? Math.min(100, Math.round((used / available) * 100)) : 0;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-black/[0.06] bg-white px-3 py-2 text-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          {DEMO_SITES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSiteId(item.id);
                setResult(null);
                setSelectedId(null);
                setFocusNonce(0);
                setFilter("all");
              }}
              title={item.note}
              aria-pressed={siteId === item.id}
              className={`rounded-full px-2.5 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber ${
                siteId === item.id ? "bg-ink text-white" : "border border-black/10 text-ink"
              }`}
            >
              {item.name}
            </button>
          ))}
        </div>
        <span className="hidden text-black/15 lg:inline">|</span>
        <p className="text-xs text-ink">
          긴급 {result?.urgent_review.length ?? 0}건 · 점검 계획{" "}
          {result?.selected_assets.length ?? 0}건 · 추가 확인{" "}
          {result?.diagnostic_review.length ?? 0}건 · 점검 시간 {available}분
        </p>
        <form
          className="ml-auto flex flex-wrap items-center gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            void runOptimize();
          }}
        >
          {PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setMinutes(preset)}
              aria-pressed={minutes === preset}
              className={`rounded-full px-2.5 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber ${
                minutes === preset ? "bg-ink text-white" : "border border-black/10 text-ink"
              }`}
            >
              {preset}분
            </button>
          ))}
          <input
            type="number"
            min={0}
            value={minutes}
            onChange={(event) => setMinutes(Number(event.target.value))}
            aria-label="점검 가능 시간(분)"
            className="w-16 rounded-full border border-black/10 px-2 py-1 text-xs outline-none ring-amber/30 focus:ring-2"
          />
          <button
            type="submit"
            disabled={pending}
            className="rounded-full bg-amber px-3 py-1 text-xs font-medium text-white disabled:opacity-70"
          >
            {pending ? "계산 중…" : "계획 실행"}
          </button>
        </form>
      </div>

      {error ? (
        <p className="rounded-xl border border-black/[0.06] bg-white px-4 py-3 text-sm text-muted">
          {error}
        </p>
      ) : (
        <div className="grid min-h-0 flex-1 gap-2 lg:grid-cols-[minmax(0,7fr)_minmax(20rem,3fr)]">
          <section className="flex min-h-[22rem] flex-col overflow-hidden lg:min-h-0">
            <SiteMap
              siteId={siteId}
              assets={assets}
              selectedId={selectedId}
              filter={filter}
              focusNonce={focusNonce}
              onFilter={setFilter}
              onSelect={selectAsset}
            />
          </section>

          <section className="grid min-h-0 grid-rows-[minmax(0,1.2fr)_minmax(10rem,0.8fr)] gap-2">
            <AssetDetail
              siteId={siteId}
              asset={selected}
              panel={panel}
              panelError={panelError}
            />
            <div className="flex min-h-0 flex-col gap-1.5">
              <div className="rounded-xl border border-black/[0.06] bg-white px-3 py-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                  <span>
                    배정 {used}분 · 잔여 {result?.remaining_minutes ?? 0}분 · A{" "}
                    {result?.selected_count_by_safety_grade.A ?? 0}/B{" "}
                    {result?.selected_count_by_safety_grade.B ?? 0}/C{" "}
                    {result?.selected_count_by_safety_grade.C ?? 0}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMethodOpen((open) => !open)}
                    className="underline-offset-2 hover:underline"
                  >
                    계산 방식
                  </button>
                </div>
                <div className="mt-1 h-1 overflow-hidden rounded-full bg-card">
                  <div className="h-full bg-amber" style={{ width: `${usage}%` }} />
                </div>
                {methodOpen ? (
                  <p className="mt-1 text-[11px] leading-4 text-muted">
                    제한 시간 안에서 안전 A→B→C 점검 건수를 사전식으로 최대화합니다. 추가 진단은
                    시간 예산에 넣지 않습니다.
                  </p>
                ) : null}
              </div>
              <PlanTabs result={result} selectedId={selectedId} onSelect={selectAsset} />
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
