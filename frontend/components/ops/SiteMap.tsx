"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import type { WorklistItem } from "@/lib/types";
import {
  CIRCUIT_PLACEMENTS,
  displayAssetId,
  type SiteId,
} from "@/lib/site-layout";
import { getPlant } from "@/lib/plant-geometry";
import { useI18n } from "@/lib/i18n";
import { cpLabel, gradeLabel } from "@/lib/ops-labels";
import { InspectionHammer } from "@/components/ops/InspectionHammer";
import type { InspectionRoute } from "@/components/ops/InspectionRoute";
import { WeatherPanel } from "@/components/ops/WeatherPanel";
import type { SiteWeather } from "@/components/ops/useSiteWeather";

function CircuitRangeNote() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        aria-label={t("map.circuitInfo")}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="grid h-4 w-4 place-items-center rounded-full border border-white/60 text-[10px] leading-none text-white"
      >
        i
      </button>
      {open ? (
        <span
          role="note"
          className="absolute bottom-full left-0 z-20 mb-1 w-56 rounded-md bg-white px-2.5 py-2 text-left text-xs font-normal leading-5 text-ink shadow-lg"
        >
          {t("map.circuitNote")}
        </span>
      ) : null}
    </span>
  );
}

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
  focusNonce,
  onSelect,
  weather,
  activePanelId = null,
  activeCircuitId = null,
  inspectionMode = null,
  motionPaused = false,
  route = null,
}: {
  siteId: SiteId;
  assets: WorklistItem[];
  selectedId: string | null;
  focusNonce: number;
  onSelect: (scenarioId: string) => void;
  weather: SiteWeather;
  activePanelId?: string | null;
  activeCircuitId?: string | null;
  inspectionMode?: "accepted" | "panel" | "recording" | null;
  motionPaused?: boolean;
  route?: InspectionRoute | null;
}) {
  const { t } = useI18n();
  const plant = getPlant(siteId);
  const byScenario = new Map(assets.map((asset) => [asset.scenario_id, asset]));
  const orderIndex = new Map((route?.order ?? []).map((id, index) => [id, index]));
  const circuits = CIRCUIT_PLACEMENTS[siteId]
    .map((item) => byScenario.get(item.scenarioId))
    .filter(
      (asset): asset is WorklistItem =>
        asset != null && asset.safety_grade === "A",
    )
    .slice()
    .sort((left, right) => {
      const leftIndex = orderIndex.get(left.scenario_id);
      const rightIndex = orderIndex.get(right.scenario_id);
      if (leftIndex == null && rightIndex == null) return 0;
      if (leftIndex == null) return 1;
      if (rightIndex == null) return -1;
      return leftIndex - rightIndex;
    });
  const [resetNonce, setResetNonce] = useState(0);
  const [zoomNonce, setZoomNonce] = useState(0);
  const [zoomIn, setZoomIn] = useState(true);

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-xl bg-[#030712]">
      <PlantCanvas
        siteId={siteId}
        assets={assets}
        selectedId={selectedId}
        filter="all"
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
        route={route}
      />

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3">
        <div className="flex items-start justify-between gap-2">
          <p className="w-fit rounded bg-ink/80 px-2 py-0.5 text-[11px] font-medium leading-4 text-white">
            {t("map.simulated")}
          </p>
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
              className="h-8 rounded-md bg-white/90 px-2.5 text-sm font-medium text-ink"
              onClick={() => setResetNonce((value) => value + 1)}
            >
              {t("map.fit")}
            </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          {circuits.length > 0 ? (
            <div className="flex flex-col items-start gap-2">
              {activeCircuitId && circuits.some((asset) => asset.scenario_id === activeCircuitId) ? (
                <div data-inspection-circuit={activeCircuitId} className="pointer-events-none">
                  <InspectionHammer paused={motionPaused} />
                </div>
              ) : null}
            <div className="pointer-events-auto rounded-md bg-red-700/90 p-2.5 text-white">
              <p className="text-[13px] font-medium">{t("map.circuitTitle")}</p>
              <p className="mb-1.5 mt-0.5 flex items-center gap-1.5 text-[12px] text-white/80">
                <span>{t("map.circuitBody")}</span>
                <CircuitRangeNote />
              </p>
              <div className="flex flex-wrap gap-1">
                {circuits.map((asset) => {
                  const index = orderIndex.get(asset.scenario_id);
                  const id = displayAssetId(asset.asset_id);
                  return (
                    <button
                      key={asset.scenario_id}
                      type="button"
                      onClick={() => onSelect(asset.scenario_id)}
                      {...(index == null ? {} : { "data-circuit-order": String(index + 1) })}
                      className={`rounded px-2.5 py-1 font-mono text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                        selectedId === asset.scenario_id
                          ? "bg-white text-ink"
                          : "bg-black/20 text-white"
                      }`}
                    >
                      {index == null ? id : `${index + 1}. ${id}`}
                    </button>
                  );
                })}
              </div>
            </div>
            </div>
          ) : null}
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
