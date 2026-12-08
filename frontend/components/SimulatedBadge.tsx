"use client";

import { useI18n } from "@/lib/i18n";

type SimulatedBadgeProps = {
  className?: string;
};

export function SimulatedBadge({ className = "" }: SimulatedBadgeProps) {
  const { t } = useI18n();
  return (
    <span
      className={`inline-flex items-center rounded-full border border-amber/30 bg-amber/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-ink ${className}`}
    >
      {t("badge.simulated")}
    </span>
  );
}
