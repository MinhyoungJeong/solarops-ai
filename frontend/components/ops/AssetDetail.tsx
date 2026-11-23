"use client";

import { useState, type ReactNode } from "react";
import { ThermalPreview } from "@/components/ThermalPreview";
import { formatConfidence } from "@/lib/format";
import { gradeLabel, planStatus, shortReason, taskLabel } from "@/lib/ops-labels";
import {
  DEMO_THERMAL_LINKS,
  displayAssetId,
  layoutBindForScenario,
  layoutId,
  type SiteId,
} from "@/lib/site-layout";
import type { PanelDetail, SafetyOptimizeAsset } from "@/lib/types";

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-black/[0.06] py-3.5 last:border-0">
      <dt className="shrink-0 text-base text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-right text-base leading-snug text-ink">{children}</dd>
    </div>
  );
}

function SoftBadge({
  tone,
  children,
}: {
  tone: "red" | "amber" | "yellow" | "blue" | "green" | "gray";
  children: ReactNode;
}) {
  const tones = {
    red: "bg-red-50 text-red-700",
    amber: "bg-orange-50 text-orange-700",
    yellow: "bg-yellow-50 text-yellow-800",
    blue: "bg-sky-50 text-sky-800",
    green: "bg-emerald-50 text-emerald-800",
    gray: "bg-black/[0.04] text-ink",
  };
  return (
    <span className={`inline-flex rounded px-2 py-0.5 text-sm font-medium ${tones[tone]}`}>
      {children}
    </span>
  );
}

function gradeTone(grade: SafetyOptimizeAsset["safety_grade"]): "red" | "amber" | "yellow" | "gray" {
  if (grade === "A") return "red";
  if (grade === "B") return "amber";
  if (grade === "C") return "yellow";
  return "gray";
}

export function AssetDetail({
  siteId,
  asset,
  panel,
  panelError,
}: {
  siteId: SiteId;
  asset: SafetyOptimizeAsset | null;
  panel: PanelDetail | null;
  panelError: boolean;
}) {
  const [openImage, setOpenImage] = useState(false);

  if (!asset) {
    return (
      <div className="flex h-full items-center justify-center rounded-lg border border-black/[0.06] bg-white px-4 text-base text-muted">
        Select a panel to inspect
      </div>
    );
  }

  const place = layoutBindForScenario(siteId, asset.scenario_id);
  const thermalLink = DEMO_THERMAL_LINKS[asset.scenario_id];
  const minutes = asset.assumed_inspection_minutes;
  const isCircuit = asset.asset_type !== "panel";
  const thermalClear = asset.predicted_class === "No-Anomaly";
  const electricalIssue = asset.task_type === "electrical_inspection";
  const prediction = thermalClear
    ? "No anomaly"
    : asset.predicted_class
      ? asset.predicted_class
      : "—";
  const location = place
    ? layoutId(place.array, place.row, place.col)
    : "Location unknown";

  return (
    <div className="flex h-full min-h-0 flex-col overflow-auto rounded-lg border border-black/[0.06] bg-white px-4 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-xl font-medium tracking-tight text-ink">
            {displayAssetId(asset.asset_id)}
          </h2>
          <p className="mt-0.5 text-[15px] text-muted">
            {isCircuit ? "Circuit" : "Panel"} · {asset.scenario_id}
          </p>
        </div>
        <SoftBadge tone={gradeTone(asset.safety_grade)}>
          {asset.safety_grade ?? "?"} {gradeLabel(asset.safety_grade)}
        </SoftBadge>
      </div>

      {thermalLink ? (
        <div className="mt-4">
          {panel ? (
            <ThermalPreview
              panel={panel}
              compact
              className="max-h-32"
              onOpen={() => setOpenImage(true)}
            />
          ) : (
            <p className="text-sm text-muted">
              {panelError ? "Could not load the thermal image." : "Loading thermal image…"}
            </p>
          )}
        </div>
      ) : null}

      <dl className="mt-2">
        <Field label="Status">{planStatus(asset)}</Field>
        <Field label="Location">{location}</Field>
        <Field label="Anomaly">
          {prediction === "—" || prediction === "No anomaly" ? (
            prediction
          ) : (
            <SoftBadge tone="blue">{prediction}</SoftBadge>
          )}
        </Field>
        <Field label="Electrical">{electricalIssue ? "Anomaly found" : "N/A"}</Field>
        {panel?.top1_prob != null ? (
          <Field label="Confidence">{formatConfidence(panel.top1_prob)}</Field>
        ) : null}
        {(asset.cp_status === "top2" || asset.cp_status === "uncertain") &&
        asset.candidate_set.length > 0 ? (
          <Field label="Candidates">{asset.candidate_set.join(" / ")}</Field>
        ) : null}
        <Field label="Action">
          <SoftBadge tone="green">{taskLabel(asset.task_type)}</SoftBadge>
        </Field>
        <Field label="Time">
          {minutes == null ? "Not assigned" : `${minutes} min`}
        </Field>
        {!thermalLink ? (
          <Field label="Note">
            {isCircuit ? shortReason(asset) : "No linked thermal image"}
          </Field>
        ) : null}
      </dl>

      {openImage && panel ? (
        <button
          type="button"
          className="fixed inset-0 z-50 grid place-items-center bg-ink/70 p-6"
          onClick={() => setOpenImage(false)}
        >
          <ThermalPreview panel={panel} className="max-h-[80vh] max-w-3xl" />
        </button>
      ) : null}
    </div>
  );
}
