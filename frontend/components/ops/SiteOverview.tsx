"use client";

import { useRef, useState } from "react";
import {
  AnomalyTypeBadge,
  InspectionPriorityBadge,
  SafetyStatusBadge,
} from "@/components/ops/WorklistBadges";
import { WorkStatusMark } from "@/components/ops/WorkStatusControl";
import { electricalAlarmLabels, overviewActionLine, showThermalDetail } from "@/lib/asset-detail-copy";
import { useI18n } from "@/lib/i18n";
import { displayAssetId } from "@/lib/site-layout";
import type { InspectionWorklist, WorklistItem } from "@/lib/types";

function siteItems(result: InspectionWorklist | null): WorklistItem[] {
  if (!result) return [];
  return [...result.urgent, ...result.inspection, ...result.review, ...result.excluded];
}

function InfoTip({ label, text }: { label: string; text: string }) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [box, setBox] = useState<{ top: number; left: number } | null>(null);
  const show = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    setBox({ top: rect.bottom + 4, left: Math.min(rect.left, window.innerWidth - 272) });
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        onMouseEnter={show}
        onFocus={show}
        onMouseLeave={() => setBox(null)}
        onBlur={() => setBox(null)}
        className="grid h-4 w-4 place-items-center rounded-full border border-black/15 text-[10px] leading-none text-muted hover:text-ink"
      >
        i
      </button>
      {box ? (
        <span
          role="tooltip"
          style={{ top: box.top, left: box.left }}
          className="fixed z-30 w-64 rounded-md border border-black/10 bg-white px-2.5 py-2 text-xs font-normal leading-5 text-ink shadow-lg"
        >
          {text}
        </span>
      ) : null}
    </>
  );
}

function contextMark(item: WorklistItem, t: (key: string) => string) {
  const bits: string[] = [];
  if (item.asset_type !== "panel") bits.push(t("dash.locationUnknown"));
  if (item.virtual_bind) bits.push(t("dash.virtual"));
  return bits.join(" · ");
}

function WorkflowCard({
  item,
  onSelect,
}: {
  item: WorklistItem;
  onSelect: (scenarioId: string) => void;
}) {
  const { t } = useI18n();
  const action = overviewActionLine(item, t);
  const mark = contextMark(item, t);
  const alarms = electricalAlarmLabels(item, t);
  const thermal = showThermalDetail(item);

  return (
    <button
      type="button"
      onClick={() => onSelect(item.scenario_id)}
      className="w-full rounded-md px-2 py-1.5 text-left hover:bg-black/[0.03]"
    >
      <span className="flex items-center gap-2">
        <span className="min-w-0 truncate text-sm font-medium text-ink">{displayAssetId(item.asset_id)}</span>
        {item.rank != null ? <span className="shrink-0 text-[11px] text-muted">{t("overview.rank", { rank: item.rank })}</span> : null}
        <span className="ml-auto shrink-0">
          <WorkStatusMark status={item.work_status ?? "todo"} />
        </span>
      </span>
      <span className="mt-1 flex flex-wrap items-center gap-1">
        <SafetyStatusBadge grade={item.safety_grade} />
        {thermal ? <AnomalyTypeBadge predictedClass={item.predicted_class} /> : null}
        {!thermal && alarms.length > 0 ? (
          <span className="inline-flex rounded-md bg-card px-1.5 py-0.5 text-[11px] font-medium leading-4 text-ink">
            {alarms.join(" · ")}
          </span>
        ) : null}
        {thermal ? <InspectionPriorityBadge priority={item.inspection_priority} /> : null}
      </span>
      {mark ? <span className="mt-1 block text-[10px] leading-4 text-muted">{mark}</span> : null}
      {action ? <span className="mt-0.5 block truncate text-xs leading-5 text-muted">{action}</span> : null}
    </button>
  );
}

function WorkflowStep({
  title,
  items,
  defaultOpen,
  onSelect,
}: {
  title: string;
  items: WorklistItem[];
  defaultOpen: boolean;
  onSelect: (scenarioId: string) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <details
      ref={(node) => {
        if (node && node.dataset.ready !== "1") {
          node.open = defaultOpen;
          node.dataset.ready = "1";
        }
      }}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="px-2 py-1"
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 py-1 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
        <span className="w-3 text-center text-xs text-muted">{open ? "▾" : "▸"}</span>
        <span>{title}</span>
        <span className="tabular-nums text-xs font-normal text-muted">{items.length}</span>
      </summary>
      {items.length > 0 ? (
        <div className="space-y-0.5 pb-1">
          {items.map((item) => (
            <WorkflowCard key={item.scenario_id} item={item} onSelect={onSelect} />
          ))}
        </div>
      ) : null}
    </details>
  );
}

export function RecommendedInspectionWorkflow({
  result,
  onSelect,
}: {
  result: InspectionWorklist | null;
  onSelect: (scenarioId: string) => void;
}) {
  const { t } = useI18n();
  return (
    <section className="shrink-0 rounded-lg border border-black/[0.06] bg-white px-1 py-2">
      <div className="flex items-center gap-2 px-2">
        <h2 className="text-sm font-medium text-ink">{t("overview.workflow")}</h2>
        <InfoTip
          label={t("overview.workflowTipLabel")}
          text={t("overview.workflowTip")}
        />
      </div>
      <WorkflowStep
        key={(result?.urgent ?? []).map((item) => item.scenario_id).join(",") || "urgent-empty"}
        title={t("overview.immediate")}
        items={result?.urgent ?? []}
        defaultOpen={(result?.urgent ?? []).length > 0}
        onSelect={onSelect}
      />
      <WorkflowStep
        key={(result?.inspection ?? []).map((item) => item.scenario_id).join(",") || "inspection-empty"}
        title={t("overview.order")}
        items={result?.inspection ?? []}
        defaultOpen={(result?.inspection ?? []).length > 0}
        onSelect={onSelect}
      />
      <WorkflowStep
        key={(result?.review ?? []).map((item) => item.scenario_id).join(",") || "review-empty"}
        title={t("overview.diagnostic")}
        items={result?.review ?? []}
        defaultOpen={(result?.review ?? []).length > 0}
        onSelect={onSelect}
      />
    </section>
  );
}

function countCp(items: WorklistItem[]) {
  const counts = { single: 0, top2: 0, uncertain: 0, noThermal: 0 };
  for (const item of items) {
    if (item.cp_status === "single") counts.single += 1;
    else if (item.cp_status === "top2") counts.top2 += 1;
    else if (item.cp_status === "uncertain") counts.uncertain += 1;
    else counts.noThermal += 1;
  }
  return counts;
}

const cpTone = {
  single: "bg-card text-ink",
  top2: "bg-amber-50 text-amber-900",
  uncertain: "bg-orange-50 text-orange-800",
  noThermal: "bg-slate-100 text-slate-600",
};

export function AiDiagnosticReview({
  result,
  onSelect,
}: {
  result: InspectionWorklist | null;
  onSelect: (scenarioId: string) => void;
}) {
  const { t } = useI18n();
  const items = siteItems(result);
  const counts = countCp(items);
  const reviewItems = items.filter((item) => item.cp_status === "top2" || item.cp_status === "uncertain");

  return (
    <section className="shrink-0 rounded-lg border border-black/[0.06] bg-white px-3 py-2">
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-medium text-ink">{t("overview.ai")}</h2>
        <InfoTip
          label={t("overview.cpTipLabel")}
          text={t("overview.cpTip")}
        />
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {(
          [
            ["single", t("overview.cp.single"), counts.single],
            ["top2", t("overview.cp.top2"), counts.top2],
            ["uncertain", t("overview.cp.uncertain"), counts.uncertain],
            ["noThermal", t("overview.cp.noThermal"), counts.noThermal],
          ] as const
        ).map(([key, label, count]) => (
          <span key={key} className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] font-medium ${cpTone[key]}`}>
            {label}
            <span className="tabular-nums">{count}</span>
          </span>
        ))}
      </div>
      {reviewItems.length === 0 ? (
        <p className="mt-2 text-xs text-muted">{t("overview.noReviews")}</p>
      ) : (
        <div className="mt-2 space-y-0.5">
          {reviewItems.map((item) => (
            <button
              key={item.scenario_id}
              type="button"
              onClick={() => onSelect(item.scenario_id)}
              aria-label={t("overview.detail", { id: displayAssetId(item.asset_id) })}
              className="w-full rounded-md px-2 py-1.5 text-left hover:bg-black/[0.03]"
            >
              <span className="flex items-center gap-2">
                <span className="min-w-0 truncate text-sm font-medium text-ink">{displayAssetId(item.asset_id)}</span>
                <span className="shrink-0 text-[11px] text-muted">{item.cp_status === "top2" ? t("overview.cp.top2") : t("overview.cp.uncertain")}</span>
              </span>
              <span className="mt-0.5 block truncate text-xs text-ink">{item.candidate_set.join(" / ")}</span>
              <span className="block text-[11px] text-muted">
                {item.field_confirmation ? t("overview.fieldVerified", { cls: item.field_confirmation.user_class }) : t("overview.fieldNeeded")}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
