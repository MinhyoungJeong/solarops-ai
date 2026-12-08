"use client";

import { useState } from "react";
import {
  AnomalyTypeBadge,
  InspectionPriorityBadge,
  SafetyStatusBadge,
} from "@/components/ops/WorklistBadges";
import { WorkStatusControl } from "@/components/ops/WorkStatusControl";
import { useI18n } from "@/lib/i18n";
import { displayAssetId } from "@/lib/site-layout";
import type { InspectionQueue, InspectionWorklist, WorklistItem } from "@/lib/types";

const FILTERS: { id: "all" | Exclude<InspectionQueue, "excluded">; countKey: "urgent" | "inspection" | "review" | "total" }[] = [
  { id: "all", countKey: "total" },
  { id: "urgent", countKey: "urgent" },
  { id: "inspection", countKey: "inspection" },
  { id: "review", countKey: "review" },
];

const filterTone: Record<(typeof FILTERS)[number]["id"], string> = {
  all: "bg-card text-ink",
  urgent: "bg-red-50 text-red-800",
  inspection: "bg-sky-50 text-sky-900",
  review: "bg-amber-50 text-amber-900",
};

function taskItems(result: InspectionWorklist | null): WorklistItem[] {
  if (!result) return [];
  return [...result.urgent, ...result.inspection, ...result.review];
}

export function InspectionWorklistPane({
  result,
  filter,
  onFilter,
  selectedId,
  onSelect,
  onStatusSaved,
  onStartInspection,
  resumeSessions = [],
  onResumeInspection,
  onPlayDemo,
  startDisabled = false,
}: {
  result: InspectionWorklist | null;
  filter: "all" | InspectionQueue;
  onFilter: (filter: "all" | InspectionQueue) => void;
  selectedId: string | null;
  onSelect: (scenarioId: string) => void;
  onStatusSaved: () => void;
  onStartInspection?: () => void;
  resumeSessions?: { id: string; label: string }[];
  onResumeInspection?: (sessionId: string) => void;
  onPlayDemo?: () => void;
  startDisabled?: boolean;
}) {
  const { t } = useI18n();
  const shown = filter === "excluded" ? "all" : filter;
  const rows = taskItems(result).filter((item) => shown === "all" || item.queue === shown);
  const counts = result?.summary;
  const taskTotal = (counts?.urgent ?? 0) + (counts?.inspection ?? 0) + (counts?.review ?? 0);

  return (
    <div className="flex shrink-0 flex-col overflow-hidden rounded-lg border border-black/[0.06] bg-white">
      <div className="border-b border-black/[0.06] px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-ink">{t("worklist.title")}</h2>
          <div className="flex flex-wrap gap-1">
            {onResumeInspection && resumeSessions.length > 0 ? (
              <ResumeControl sessions={resumeSessions} onResume={onResumeInspection} />
            ) : null}
            {onStartInspection ? (
              <button
                type="button"
                onClick={onStartInspection}
                disabled={startDisabled}
                className="rounded bg-ink px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
              >
                {t("worklist.start")}
              </button>
            ) : null}
            {onPlayDemo ? (
              <button type="button" onClick={onPlayDemo} className="rounded border border-black/10 px-2.5 py-1 text-xs font-medium text-ink">
                {t("worklist.demo")}
              </button>
            ) : null}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={shown === item.id}
              onClick={() => onFilter(item.id)}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium leading-4 ${
                shown === item.id ? "bg-ink text-white" : filterTone[item.id]
              }`}
            >
              {t(item.id === "all" ? "queue.all" : `queue.${item.id}`)}
              <span className="tabular-nums">{item.id === "all" ? taskTotal : counts ? counts[item.countKey] : 0}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="max-h-64 min-h-0 overflow-auto">
        <table className="w-full table-fixed border-collapse text-left">
          <thead className="sticky top-0 bg-white text-[10px] uppercase leading-3 tracking-wide text-muted">
            <tr>
              <th className="w-[22%] px-1 py-1.5 font-semibold">{t("worklist.asset")}</th>
              <th className="px-1 py-1.5 font-semibold">{t("worklist.anomaly")}</th>
              <th className="px-1 py-1.5 font-semibold">{t("worklist.safety")}</th>
              <th className="px-1 py-1.5 font-semibold">{t("worklist.priority")}</th>
              <th className="w-[5.25rem] px-1 py-1.5 font-semibold">{t("worklist.status")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => (
              <WorklistRow
                key={item.scenario_id}
                item={item}
                selected={selectedId === item.scenario_id}
                onSelect={onSelect}
                onStatusSaved={onStatusSaved}
              />
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted">{t("worklist.empty")}</p>
        ) : null}
      </div>
    </div>
  );
}

function WorklistRow({
  item,
  selected,
  onSelect,
  onStatusSaved,
}: {
  item: WorklistItem;
  selected: boolean;
  onSelect: (scenarioId: string) => void;
  onStatusSaved: () => void;
}) {
  const { t } = useI18n();
  return (
    <tr
      onClick={() => onSelect(item.scenario_id)}
      className={`cursor-pointer border-b border-black/[0.05] align-middle ${
        selected ? "bg-amber/10" : "hover:bg-black/[0.03]"
      }`}
    >
      <td className="overflow-hidden px-1 py-1.5">
        <span className="block truncate font-mono text-xs font-medium text-ink">{displayAssetId(item.asset_id)}</span>
        {item.field_confirmation ? (
          <span className="block truncate text-[10px] text-muted">
            {t("overview.fieldVerified", { cls: item.field_confirmation.user_class })}
          </span>
        ) : null}
      </td>
      <td className="overflow-hidden px-1 py-1.5">
        <AnomalyTypeBadge predictedClass={item.predicted_class} />
      </td>
      <td className="overflow-hidden px-1 py-1.5">
        <SafetyStatusBadge grade={item.safety_grade} />
      </td>
      <td className="overflow-hidden px-1 py-1.5">
        {item.queue === "urgent" ? (
          <span className="inline-flex max-w-full whitespace-normal rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-red-800">
            {t("plan.immediate")}
          </span>
        ) : (
          <InspectionPriorityBadge priority={item.inspection_priority} />
        )}
      </td>
      <td className="overflow-visible px-1 py-1">
        <WorkStatusControl
          scenarioId={item.scenario_id}
          status={item.work_status ?? "todo"}
          onSaved={onStatusSaved}
        />
      </td>
    </tr>
  );
}

function ResumeControl({
  sessions,
  onResume,
}: {
  sessions: { id: string; label: string }[];
  onResume: (sessionId: string) => void;
}) {
  const { t } = useI18n();
  const [sessionId, setSessionId] = useState(sessions[0]?.id ?? "");
  const selected = sessions.some((item) => item.id === sessionId) ? sessionId : sessions[0]?.id ?? "";
  return (
    <span className="inline-flex items-center gap-1">
      {sessions.length > 1 ? (
        <select
          aria-label={t("worklist.session")}
          value={selected}
          onChange={(event) => setSessionId(event.target.value)}
          className="max-w-[9rem] rounded border border-black/10 bg-white px-1 py-1 text-xs text-ink"
        >
          {sessions.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      ) : null}
      <button
        type="button"
        onClick={() => selected && onResume(selected)}
        className="rounded border border-black/10 px-2.5 py-1 text-xs font-medium text-ink"
      >
        {t("worklist.resume")}
      </button>
    </span>
  );
}
