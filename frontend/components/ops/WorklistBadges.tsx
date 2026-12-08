"use client";

import { useI18n } from "@/lib/i18n";
import { messages } from "@/lib/i18n-dict";
import { priorityLabel, safetyStatusLabel } from "@/lib/ops-labels";
import type { InspectionPriority, SafetyGrade, WorklistSummary } from "@/lib/types";

const badge = "inline-flex max-w-full whitespace-normal rounded-md px-1.5 py-0.5 text-[11px] font-medium leading-4";

const safetyTone: Record<"A" | "B" | "C" | "none", string> = {
  A: "bg-red-50 text-red-800",
  B: "bg-orange-50 text-orange-800",
  C: "bg-sky-50 text-sky-900",
  none: "bg-slate-100 text-slate-600",
};

const priorityTone: Record<InspectionPriority | "none", string> = {
  High: "bg-purple-50 text-purple-800",
  Medium: "bg-indigo-50 text-indigo-800",
  Low: "bg-teal-50 text-teal-800",
  "N/A": "bg-slate-100 text-slate-600",
  none: "bg-slate-100 text-slate-600",
};

export function SafetyStatusBadge({ grade }: { grade: SafetyGrade }) {
  const { t } = useI18n();
  const label = safetyStatusLabel(grade, t);
  return (
    <span className={`${badge} ${safetyTone[grade ?? "none"]}`} aria-label={`Safety Status: ${label}`}>
      {label}
    </span>
  );
}

export function InspectionPriorityBadge({
  priority,
}: {
  priority: InspectionPriority | null;
}) {
  const { t } = useI18n();
  const label = priorityLabel(priority, t);
  return (
    <span
      className={`${badge} ${priorityTone[priority ?? "none"]}`}
      aria-label={`Inspection Priority: ${label}`}
    >
      {label}
    </span>
  );
}

export function AnomalyTypeBadge({
  predictedClass,
}: {
  predictedClass: string | null;
}) {
  const { t } = useI18n();
  const missing = predictedClass == null || predictedClass === "";
  const normal = predictedClass === "No-Anomaly";
  const classKey = predictedClass ? `class.${predictedClass}.label` : "";
  const label = missing ? t("anomaly.none") : classKey && messages.en[classKey] ? t(classKey) : predictedClass;
  const tone = missing || normal ? "bg-slate-100 text-slate-600" : "bg-card text-ink";
  return (
    <span className={`${badge} ${tone}`} aria-label={`Anomaly Type: ${label}`}>
      {label}
    </span>
  );
}

const summaryTone: Record<keyof WorklistSummary, string> = {
  total: "bg-card text-ink",
  urgent: "bg-red-50 text-red-800",
  inspection: "bg-sky-50 text-sky-900",
  review: "bg-amber-50 text-amber-900",
  excluded: "bg-slate-100 text-slate-600",
};

const summaryLabel: Record<keyof WorklistSummary, string> = {
  total: "Total",
  urgent: "Urgent",
  inspection: "Inspection",
  review: "Review",
  excluded: "Excluded",
};

export function WorklistSummaryChips({
  summary,
}: {
  summary: WorklistSummary | null | undefined;
}) {
  const { t } = useI18n();
  const counts: WorklistSummary = summary ?? {
    total: 0,
    urgent: 0,
    inspection: 0,
    review: 0,
    excluded: 0,
  };
  return (
    <div className="flex flex-wrap gap-1">
      {(Object.keys(summaryLabel) as (keyof WorklistSummary)[]).map((key) => (
        <span
          key={key}
          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium leading-4 ${summaryTone[key]}`}
        >
          {t(`summary.${key}`)}
          <span>{counts[key]}</span>
        </span>
      ))}
    </div>
  );
}
