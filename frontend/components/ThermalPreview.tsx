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

  if (compact) {
    return (
      <div className={`relative overflow-hidden rounded-md bg-black ${className}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={`Thermal image for ${panel.id}`}
          className="max-h-32 w-full object-contain"
          style={{ imageRendering: "pixelated" }}
        />
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            className="absolute bottom-2 right-2 rounded bg-white/90 px-2 py-1 text-xs text-ink"
          >
            Enlarge
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className={`overflow-hidden rounded-md border border-black/[0.06] bg-black ${className}`}>
      <div className="flex items-center justify-between px-4 py-2.5 text-sm text-white/70">
        <span>Thermal</span>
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
