"use client";

import { useState } from "react";
import { displayAssetId } from "@/lib/site-layout";
import { cpLabel, shortReason, taskLabel } from "@/lib/ops-labels";
import type { SafetyOptimizeAsset, SafetyOptimizeResult } from "@/lib/types";

type TabId = "plan" | "urgent" | "review" | "excluded";

function Row({
  asset,
  selected,
  onSelect,
  meta,
}: {
  asset: SafetyOptimizeAsset;
  selected: boolean;
  onSelect: (id: string) => void;
  meta: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(asset.scenario_id)}
      className={`flex w-full items-center justify-between gap-3 border-b border-black/[0.05] px-1 py-2.5 text-left last:border-0 ${
        selected ? "bg-black/[0.04]" : "hover:bg-black/[0.03]"
      }`}
    >
      <span className="truncate text-[15px] font-medium text-ink">
        {displayAssetId(asset.asset_id)}
      </span>
      <span className="shrink-0 text-[13px] text-muted">{meta}</span>
    </button>
  );
}

export function PlanTabs({
  result,
  selectedId,
  onSelect,
}: {
  result: SafetyOptimizeResult | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const [tab, setTab] = useState<TabId>("plan");
  const selected = result?.selected_assets ?? [];
  const urgent = result?.urgent_review ?? [];
  const review = result?.diagnostic_review ?? [];
  const occupied = new Set(
    [...selected, ...urgent, ...review].map((asset) => asset.scenario_id),
  );
  const excluded = (result?.excluded_assets ?? []).filter(
    (asset) => !occupied.has(asset.scenario_id),
  );

  const tabs: { id: TabId; label: string; count: number }[] = [
    { id: "plan", label: "Plan", count: selected.length },
    { id: "urgent", label: "Urgent", count: urgent.length },
    { id: "review", label: "Review", count: review.length },
    { id: "excluded", label: "Excluded", count: excluded.length },
  ];

  const rows =
    tab === "plan" ? selected : tab === "urgent" ? urgent : tab === "review" ? review : excluded;

  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-lg border border-black/[0.06] bg-white px-4 py-3">
      <div className="flex gap-4 border-b border-black/[0.06]">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`-mb-px border-b-2 pb-2 text-[15px] ${
              tab === item.id
                ? "border-ink font-medium text-ink"
                : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {item.label} {item.count}
          </button>
        ))}
      </div>
      <div className="mt-1 min-h-0 flex-1 overflow-auto">
        {rows.length === 0 ? (
          <p className="px-1 py-6 text-center text-[15px] text-muted">This list is empty.</p>
        ) : (
          rows.map((asset) => (
            <Row
              key={`${tab}-${asset.scenario_id}`}
              asset={asset}
              selected={selectedId === asset.scenario_id}
              onSelect={onSelect}
              meta={
                tab === "plan"
                  ? `${asset.safety_grade ?? "—"} · ${asset.predicted_class ?? taskLabel(asset.task_type)} · ${asset.assumed_inspection_minutes ?? "—"} min`
                  : tab === "urgent"
                    ? `A · ${shortReason(asset)}`
                    : tab === "review"
                      ? `${cpLabel(asset.cp_status)} · ${(asset.candidate_set ?? []).slice(0, 2).join("/") || "no candidates"}`
                      : `${asset.safety_grade ?? "—"} · ${asset.in_diagnostic_review ? "diagnostic" : asset.in_urgent_review ? "urgent" : "excluded"}`
              }
            />
          ))
        )}
      </div>
    </div>
  );
}
