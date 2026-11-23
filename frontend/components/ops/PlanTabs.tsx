"use client";

import { useState } from "react";
import { displayAssetId } from "@/lib/site-layout";
import { cpLabel, shortReason, taskLabel } from "@/lib/ops-labels";
import type { SafetyOptimizeAsset, SafetyOptimizeResult } from "@/lib/types";

function shortUrgent(asset: SafetyOptimizeAsset) {
  return shortReason(asset);
}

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
      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${
        selected ? "bg-ink text-white" : "bg-card text-ink hover:bg-card/80"
      }`}
    >
      <span className="truncate font-medium">{displayAssetId(asset.asset_id)}</span>
      <span className={`shrink-0 text-xs ${selected ? "text-white/80" : "text-muted"}`}>
        {meta}
      </span>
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
    { id: "plan", label: "점검 계획", count: selected.length },
    { id: "urgent", label: "긴급 대응", count: urgent.length },
    { id: "review", label: "추가 확인", count: review.length },
    { id: "excluded", label: "제외", count: excluded.length },
  ];

  const rows =
    tab === "plan" ? selected : tab === "urgent" ? urgent : tab === "review" ? review : excluded;

  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-black/[0.06] bg-white p-3">
      <div className="flex gap-1 overflow-x-auto">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-full px-2.5 py-1 text-xs ${
              tab === item.id ? "bg-ink text-white" : "text-muted hover:text-ink"
            }`}
          >
            {item.label} {item.count}
          </button>
        ))}
      </div>
      <div className="mt-2 min-h-0 flex-1 space-y-1 overflow-auto">
        {rows.length === 0 ? (
          <p className="px-1 py-3 text-center text-sm text-muted">해당 목록이 비어 있습니다.</p>
        ) : (
          rows.map((asset) => (
            <Row
              key={`${tab}-${asset.scenario_id}`}
              asset={asset}
              selected={selectedId === asset.scenario_id}
              onSelect={onSelect}
              meta={
                tab === "plan"
                  ? `${asset.safety_grade ?? "—"} | ${asset.predicted_class ?? taskLabel(asset.task_type)} | ${asset.assumed_inspection_minutes ?? "—"}분`
                  : tab === "urgent"
                    ? `A | ${shortUrgent(asset)}`
                    : tab === "review"
                      ? `${cpLabel(asset.cp_status)} | ${(asset.candidate_set ?? []).slice(0, 2).join("/") || "후보 없음"}`
                      : `${asset.safety_grade ?? "—"} | ${asset.in_diagnostic_review ? "진단 확인" : asset.in_urgent_review ? "긴급" : "제외"}`
              }
            />
          ))
        )}
      </div>
    </div>
  );
}
