import { getApiBaseUrl } from "@/lib/api";
import type { PanelDetail } from "@/lib/types";

export function ThermalPreview({
  panel,
  className = "",
  compact = false,
  onOpen,
}: {
  panel: PanelDetail;
  className?: string;
  compact?: boolean;
  onOpen?: () => void;
}) {
  const src = panel.thermal_image_url.startsWith("http")
    ? panel.thermal_image_url
    : `${getApiBaseUrl()}${panel.thermal_image_url}`;

  return (
    <div
      className={`overflow-hidden rounded-card border border-black/[0.06] bg-ink ${className}`}
    >
      <div
        className={`flex items-center justify-between text-[11px] uppercase tracking-[0.16em] text-white/60 ${
          compact ? "px-3 py-2" : "px-4 py-3"
        }`}
      >
        <span>열화상</span>
        <span className="flex items-center gap-2">
          {panel.id}
          {onOpen ? (
            <button
              type="button"
              onClick={onOpen}
              className="normal-case tracking-normal text-amber hover:underline"
            >
              크게 보기
            </button>
          ) : null}
        </span>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={`Thermal image for ${panel.id}`}
        className={`w-full bg-black object-contain ${compact ? "max-h-36" : "h-auto"}`}
        style={{ imageRendering: "pixelated" }}
      />
    </div>
  );
}
