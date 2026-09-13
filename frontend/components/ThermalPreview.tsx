import type { PanelDetail } from "@/lib/types";

const palettes: Record<string, string[]> = {
  normal: ["#1d4e89", "#2a6f97", "#468faf", "#61a5c2"],
  hotspot: ["#1d3557", "#e76f51", "#f4a261", "#e9c46a"],
  unknown: ["#14213d", "#7b2cbf", "#c77dff", "#f4a261"],
  diode: ["#0d1b2a", "#ee6c4d", "#e0a458", "#1d3557"],
  soiling: ["#1b263b", "#415a77", "#e09f3e", "#9e2a2b"],
  crack: ["#240046", "#ff6d00", "#ff9e00", "#3c096c"],
  pid: ["#1d3557", "#457b9d", "#e63946", "#f4a261"],
};

function pickPalette(panel: PanelDetail) {
  const fault = (panel.fault_type ?? "").toLowerCase();
  if (fault.includes("hot")) return palettes.hotspot;
  if (fault.includes("diode")) return palettes.diode;
  if (fault.includes("soil")) return palettes.soiling;
  if (fault.includes("shadow")) return palettes.soiling;
  if (fault.includes("crack")) return palettes.crack;
  if (fault.includes("pid")) return palettes.pid;
  if (panel.status === "unknown_anomaly" || fault.includes("unclassified")) {
    return palettes.unknown;
  }
  if (!panel.fault_type) return palettes.normal;
  return palettes.hotspot;
}

function hashSeed(value: string) {
  return value.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0);
}

export function ThermalPreview({
  panel,
  className = "",
}: {
  panel: PanelDetail;
  className?: string;
}) {
  const palette = pickPalette(panel);
  const seed = hashSeed(panel.id);
  const cells = Array.from({ length: 72 }, (_, index) => {
    const wave = Math.sin((index + seed) * 0.45);
    const hot =
      panel.status !== "normal" &&
      (Boolean(panel.fault_type) || panel.status === "unknown_anomaly") &&
      index % 11 === seed % 7 &&
      index > 18 &&
      index < 58;
    const color = hot
      ? palette[palette.length - 1]
      : palette[Math.abs(Math.round(wave + index + seed)) % palette.length];
    return color;
  });

  return (
    <div
      className={`overflow-hidden rounded-card border border-black/[0.06] bg-ink ${className}`}
    >
      <div className="flex items-center justify-between px-4 py-3 text-[11px] uppercase tracking-[0.16em] text-white/60">
        <span>Thermal frame</span>
        <span>{panel.id}</span>
      </div>
      <svg viewBox="0 0 12 6" className="h-auto w-full" aria-hidden="true">
        {cells.map((color, index) => {
          const x = index % 12;
          const y = Math.floor(index / 12);
          return (
            <rect
              key={`${panel.id}-${index}`}
              x={x}
              y={y}
              width="1"
              height="1"
              fill={color}
            />
          );
        })}
      </svg>
    </div>
  );
}
