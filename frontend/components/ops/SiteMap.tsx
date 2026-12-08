"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import type { WorklistItem } from "@/lib/types";
import {
  CIRCUIT_PLACEMENTS,
  displayAssetId,
  type GradeFilter,
  type SiteId,
} from "@/lib/site-layout";
import { getPlant } from "@/lib/plant-geometry";
import { useI18n } from "@/lib/i18n";
import { cpLabel, gradeLabel } from "@/lib/ops-labels";
import { WeatherPanel } from "@/components/ops/WeatherPanel";
import type { SiteWeather } from "@/components/ops/useSiteWeather";

const PlantCanvas = dynamic(
  () => import("@/components/ops/PlantCanvas").then((mod) => mod.PlantCanvas),
  {
    ssr: false,
    loading: () => <div className="h-full w-full bg-[#030712]" />,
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
  weather,
  activePanelId = null,
  inspectionMode = null,
  motionPaused = false,
}: {
  siteId: SiteId;
  assets: WorklistItem[];
  selectedId: string | null;
  filter: GradeFilter;
  focusNonce: number;
  onFilter: (filter: GradeFilter) => void;
  onSelect: (scenarioId: string) => void;
  weather: SiteWeather;
  activePanelId?: string | null;
  inspectionMode?: "accepted" | "panel" | "recording" | null;
  motionPaused?: boolean;
}) {
  const { t } = useI18n();
  const plant = getPlant(siteId);
  const byScenario = new Map(assets.map((asset) => [asset.scenario_id, asset]));
  const circuits = CIRCUIT_PLACEMENTS[siteId]
    .map((item) => byScenario.get(item.scenarioId))
    .filter(
      (asset): asset is WorklistItem =>
        asset != null && asset.safety_grade === "A",
    );
  const [resetNonce, setResetNonce] = useState(0);
  const [zoomNonce, setZoomNonce] = useState(0);
  const [zoomIn, setZoomIn] = useState(true);

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-xl bg-[#030712]">
      <PlantCanvas
        siteId={siteId}
        assets={assets}
        selectedId={selectedId}
        filter={filter}
        focusNonce={focusNonce}
        resetNonce={resetNonce}
        zoomNonce={zoomNonce}
        zoomIn={zoomIn}
        weather={weather.condition}
        period={weather.period}
        sun={weather.solar.sun}
        moon={weather.moon}
        onSelect={onSelect}
        activePanelId={activePanelId}
        inspectionMode={inspectionMode}
        motionPaused={motionPaused}
      />

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="pointer-events-auto space-y-1.5">
            <div className="rounded-md bg-ink/80 px-3 py-2 text-[13px] text-white">
              <p className="font-medium">{t("map.simulated")}</p>
              <p className="mt-0.5 text-white/70">{t("map.virtualNote")}</p>
            </div>
            <div className="flex flex-wrap gap-1">
              {(["all", "A", "B", "C", "review"] as GradeFilter[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onFilter(id)}
                  className={`rounded px-2.5 py-1 text-[13px] ${
                    filter === id ? "bg-white text-ink" : "bg-ink/55 text-white"
                  }`}
                >
                  {id === "all" ? t("queue.all") : id === "review" ? t("grade.review") : gradeLabel(id, t)}
                </button>
              ))}
            </div>
          </div>
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            <WeatherPanel
              live={weather.live}
              status={weather.status}
              condition={weather.condition}
              period={weather.period}
              previewWeather={weather.previewWeather}
              previewPeriod={weather.previewPeriod}
              onPreviewWeather={weather.setPreviewWeather}
              onPreviewPeriod={weather.setPreviewPeriod}
              onLive={weather.clearPreview}
            />
            <div className="flex gap-1">
            <button
              type="button"
              className="h-8 w-8 rounded-md bg-white/90 text-lg text-ink"
              aria-label={t("map.zoomIn")}
              onClick={() => {
                setZoomIn(true);
                setZoomNonce((value) => value + 1);
              }}
            >
              +
            </button>
            <button
              type="button"
              className="h-8 w-8 rounded-md bg-white/90 text-lg text-ink"
              aria-label={t("map.zoomOut")}
              onClick={() => {
                setZoomIn(false);
                setZoomNonce((value) => value + 1);
              }}
            >
              −
            </button>
            <button
              type="button"
              className="h-8 rounded-md bg-white/90 px-2.5 text-sm text-ink"
              onClick={() => setResetNonce((value) => value + 1)}
            >
              {t("map.fit")}
            </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-2">
          {circuits.length > 0 ? (
            <div className="pointer-events-auto rounded-md bg-red-700/90 p-2.5 text-white">
              <p className="text-[13px] font-medium">{t("map.circuitTitle")}</p>
              <p className="mb-1.5 mt-0.5 text-[12px] text-white/80">
                {t("map.circuitBody")}
              </p>
              <div className="flex flex-wrap gap-1">
                {circuits.map((asset) => (
                  <button
                    key={asset.scenario_id}
                    type="button"
                    onClick={() => onSelect(asset.scenario_id)}
                    className={`rounded px-2.5 py-1 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                      selectedId === asset.scenario_id
                        ? "bg-white text-ink"
                        : "bg-black/20 text-white"
                    }`}
                  >
                    {displayAssetId(asset.asset_id)}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <span />
          )}
          <ul className="pointer-events-none flex flex-wrap gap-x-3 rounded-md bg-ink/70 px-3 py-1.5 text-[13px] text-white/90">
            <li>{t("map.legendA")}</li>
            <li>{t("map.legendB")}</li>
            <li>{t("map.legendC")}</li>
            <li>{t("map.legendReview")}</li>
          </ul>
        </div>
      </div>

      <div className="sr-only">
        {plant.flagged.map((cell) => {
          const asset = byScenario.get(cell.scenarioId ?? "");
          if (!cell.scenarioId) return null;
          return (
            <button key={cell.layoutId} type="button" onClick={() => onSelect(cell.scenarioId!)}>
              {t("map.hover", { id: cell.layoutId, grade: gradeLabel(asset?.safety_grade ?? null, t), cp: cpLabel(asset?.cp_status ?? null, t) })}
            </button>
          );
        })}
      </div>
    </div>
  );
}
