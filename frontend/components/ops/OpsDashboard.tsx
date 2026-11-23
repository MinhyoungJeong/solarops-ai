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
      setError("Could not reach the safety optimizer API.");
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
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-black/[0.06] bg-white px-4 py-2.5">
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
                setFilter("all");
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
        <span className="hidden h-5 w-px bg-black/10 lg:inline-block" />
        <p className="text-[15px] text-ink">
          Urgent {result?.urgent_review.length ?? 0} · Plan{" "}
          {result?.selected_assets.length ?? 0} · Review{" "}
          {result?.diagnostic_review.length ?? 0} · Window {available} min
        </p>
        <form
          className="ml-auto flex flex-wrap items-center gap-2"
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
              className={`rounded px-3 py-1.5 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber ${
                minutes === preset ? "bg-ink text-white" : "border border-black/10 text-ink"
              }`}
            >
              {preset} min
            </button>
          ))}
          <input
            type="number"
            min={0}
            value={minutes}
            onChange={(event) => setMinutes(Number(event.target.value))}
            aria-label="Available inspection minutes"
            className="w-[4.5rem] rounded border border-black/10 px-2.5 py-1.5 text-[15px] outline-none ring-amber/30 focus:ring-2"
          />
          <button
            type="submit"
            disabled={pending}
            className="rounded bg-amber px-3.5 py-1.5 text-[15px] font-medium text-white disabled:opacity-70"
          >
            {pending ? "Planning…" : "Run plan"}
          </button>
        </form>
      </div>

      {error ? (
        <p className="rounded-xl border border-black/[0.06] bg-white px-4 py-3 text-sm text-muted">
          {error}
        </p>
      ) : (
        <div className="grid min-h-0 flex-1 gap-2 lg:grid-cols-[minmax(0,6.5fr)_minmax(24rem,3.2fr)]">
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

          <section className="grid min-h-0 grid-rows-[minmax(0,1.35fr)_minmax(9rem,0.65fr)] gap-2">
            <AssetDetail
              siteId={siteId}
              asset={selected}
              panel={panel}
              panelError={panelError}
            />
            <div className="flex min-h-0 flex-col gap-2">
              <div className="rounded-lg border border-black/[0.06] bg-white px-4 py-2.5">
                <div className="flex items-center justify-between gap-3 text-[14px] text-muted">
                  <span>
                    {used} min assigned · {result?.remaining_minutes ?? 0} min left · A{" "}
                    {result?.selected_count_by_safety_grade.A ?? 0} / B{" "}
                    {result?.selected_count_by_safety_grade.B ?? 0} / C{" "}
                    {result?.selected_count_by_safety_grade.C ?? 0}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMethodOpen((open) => !open)}
                    className="text-ink/70 hover:text-ink"
                  >
                    Method
                  </button>
                </div>
                <div className="mt-2 h-1 overflow-hidden rounded bg-black/[0.06]">
                  <div className="h-full bg-amber" style={{ width: `${usage}%` }} />
                </div>
                {methodOpen ? (
                  <p className="mt-2 text-[13px] leading-5 text-muted">
                    Maximize A→B→C inspection counts within the time limit.
                    Diagnostic review is not in the time budget.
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
