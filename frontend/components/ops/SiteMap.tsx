"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import type { SafetyOptimizeAsset } from "@/lib/types";
import {
  CIRCUIT_PLACEMENTS,
  displayAssetId,
  type GradeFilter,
  type SiteId,
} from "@/lib/site-layout";
import { getPlant } from "@/lib/plant-geometry";
import { cpLabel, gradeLabel } from "@/lib/ops-labels";

const PlantCanvas = dynamic(
  () => import("@/components/ops/PlantCanvas").then((mod) => mod.PlantCanvas),
  {
    ssr: false,
    loading: () => <div className="h-full w-full bg-[#8e9b82]" />,
  },
);

export function SiteMap({
  siteId,
  assets,
  selectedId,
  filter,
  focusNonce,
  onFilter,
  onSelect,
}: {
  siteId: SiteId;
  assets: SafetyOptimizeAsset[];
  selectedId: string | null;
  filter: GradeFilter;
  focusNonce: number;
  onFilter: (filter: GradeFilter) => void;
  onSelect: (scenarioId: string) => void;
}) {
  const plant = getPlant(siteId);
  const byScenario = new Map(assets.map((asset) => [asset.scenario_id, asset]));
  const circuits = CIRCUIT_PLACEMENTS[siteId]
    .map((item) => byScenario.get(item.scenarioId))
    .filter((asset): asset is SafetyOptimizeAsset => Boolean(asset));
  const [resetNonce, setResetNonce] = useState(0);
  const [zoomNonce, setZoomNonce] = useState(0);
  const [zoomIn, setZoomIn] = useState(true);

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-xl bg-[#8e9b82]">
      <PlantCanvas
        siteId={siteId}
        assets={assets}
        selectedId={selectedId}
        filter={filter}
        focusNonce={focusNonce}
        resetNonce={resetNonce}
        zoomNonce={zoomNonce}
        zoomIn={zoomIn}
        onSelect={onSelect}
      />

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="pointer-events-auto space-y-1.5">
            <div className="rounded-lg bg-ink/80 px-2.5 py-1.5 text-[11px] text-white">
              <p className="font-medium tracking-[0.12em]">SIMULATED SITE · 가상 배치</p>
              <p className="mt-0.5 text-white/70">3D 시뮬레이션 · GPS 없음 · 점검 구역은 가상 표시</p>
            </div>
            <div className="flex flex-wrap gap-1">
              {(["all", "A", "B", "C", "review"] as GradeFilter[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onFilter(id)}
                  className={`rounded-full px-2 py-0.5 text-[11px] ${
                    filter === id ? "bg-white text-ink" : "bg-ink/55 text-white"
                  }`}
                >
                  {id === "all" ? "전체" : id === "review" ? "추가 확인" : gradeLabel(id)}
                </button>
              ))}
            </div>
          </div>
          <div className="pointer-events-auto flex gap-1">
            <button
              type="button"
              className="h-8 w-8 rounded-lg bg-white/90 text-lg text-ink"
              aria-label="확대"
              onClick={() => {
                setZoomIn(true);
                setZoomNonce((value) => value + 1);
              }}
            >
              +
            </button>
            <button
              type="button"
              className="h-8 w-8 rounded-lg bg-white/90 text-lg text-ink"
              aria-label="축소"
              onClick={() => {
                setZoomIn(false);
                setZoomNonce((value) => value + 1);
              }}
            >
              −
            </button>
            <button
              type="button"
              className="h-8 rounded-lg bg-white/90 px-2 text-xs text-ink"
              onClick={() => setResetNonce((value) => value + 1)}
            >
              전체
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-2">
          {circuits.length > 0 ? (
            <div className="pointer-events-auto rounded-lg bg-ink/80 p-2 text-white">
              <p className="mb-1 text-[10px] uppercase tracking-[0.14em] text-white/60">
                위치 미확인 긴급 대응
              </p>
              <div className="flex flex-wrap gap-1">
                {circuits.map((asset) => (
                  <button
                    key={asset.scenario_id}
                    type="button"
                    onClick={() => onSelect(asset.scenario_id)}
                    className={`rounded-full px-2 py-1 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber ${
                      selectedId === asset.scenario_id
                        ? "bg-white text-ink"
                        : asset.safety_grade === "A"
                          ? "bg-red-600 text-white ops-pulse"
                          : "bg-white/20 text-white"
                    }`}
                  >
                    {displayAssetId(asset.asset_id)} · {asset.safety_grade ?? "—"}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <span />
          )}
          <ul className="pointer-events-none flex flex-wrap gap-x-3 rounded-lg bg-ink/70 px-2.5 py-1.5 text-[11px] text-white/90">
            <li>A 긴급</li>
            <li>B 점검</li>
            <li>C 일반</li>
            <li>? 추가 확인</li>
          </ul>
        </div>
      </div>

      <div className="sr-only">
        {plant.flagged.map((cell) => {
          const asset = byScenario.get(cell.scenarioId ?? "");
          if (!cell.scenarioId) return null;
          return (
            <button key={cell.layoutId} type="button" onClick={() => onSelect(cell.scenarioId!)}>
              {cell.layoutId} · {gradeLabel(asset?.safety_grade ?? null)} · {cpLabel(asset?.cp_status ?? null)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
