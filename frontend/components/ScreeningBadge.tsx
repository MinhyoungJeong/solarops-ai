"use client";

import { useI18n } from "@/lib/i18n";

export function ScreeningBadge() {
  const { t } = useI18n();
  return (
    <span className="inline-flex rounded-full border border-amber/40 bg-amber/10 px-3 py-1 text-[11px] font-medium text-ink">
      {t("screen.badge")}
    </span>
  );
}
