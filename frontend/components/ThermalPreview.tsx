"use client";

import { getApiBaseUrl } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { PanelDetail } from "@/lib/types";

export function ThermalPreview({
  panel,
  imageUrl,
  label,
  className = "",
  compact = false,
  onOpen,
}: {
  panel?: PanelDetail | null;
  imageUrl?: string | null;
  label?: string;
  className?: string;
  compact?: boolean;
  onOpen?: () => void;
}) {
  const { t } = useI18n();
  const raw = imageUrl ?? panel?.thermal_image_url;
  if (!raw) return null;
  const src = raw.startsWith("http") ? raw : `${getApiBaseUrl()}${raw}`;
  const alt = label ?? (panel ? t("thermal.alt", { id: panel.id }) : t("thermal.altGeneric"));

  if (compact) {
    return (
      <div className={`relative inline-flex overflow-hidden rounded-md border border-black/[0.06] bg-white ${className}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          className="block h-32 w-auto max-w-full"
          style={{ imageRendering: "pixelated" }}
        />
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            className="absolute bottom-2 right-2 rounded bg-white/90 px-2 py-1 text-xs text-ink"
          >
            {t("thermal.enlarge")}
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className={`overflow-hidden rounded-md border border-black/[0.06] bg-black ${className}`}>
      <div className="flex items-center justify-between px-4 py-2.5 text-sm text-white/70">
        <span>{t("thermal.caption")}</span>
        <span className={label || panel?.id ? "font-mono" : undefined}>{label ?? panel?.id ?? t("thermal.caption")}</span>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        className="h-auto w-full bg-black object-contain"
        style={{ imageRendering: "pixelated" }}
      />
    </div>
  );
}
