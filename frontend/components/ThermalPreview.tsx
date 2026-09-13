import { getApiBaseUrl } from "@/lib/api";
import type { PanelDetail } from "@/lib/types";

export function ThermalPreview({
  panel,
  className = "",
}: {
  panel: PanelDetail;
  className?: string;
}) {
  const src = panel.thermal_image_url.startsWith("http")
    ? panel.thermal_image_url
    : `${getApiBaseUrl()}${panel.thermal_image_url}`;

  return (
    <div
      className={`overflow-hidden rounded-card border border-black/[0.06] bg-ink ${className}`}
    >
      <div className="flex items-center justify-between px-4 py-3 text-[11px] uppercase tracking-[0.16em] text-white/60">
        <span>Thermal frame</span>
        <span>{panel.id}</span>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={`Thermal image for ${panel.id}`}
        className="h-auto w-full bg-black object-contain"
        style={{ imageRendering: "pixelated" }}
      />
    </div>
  );
}
