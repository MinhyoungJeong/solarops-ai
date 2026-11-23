"use client";

import { PERIOD_LABELS, PREVIEW_PERIODS, type DayPeriod } from "@/lib/solar";
import {
  PREVIEW_CONDITIONS,
  WEATHER_LABELS,
  type WeatherCondition,
  type WeatherSnapshot,
} from "@/lib/weather-types";

function fmt(value: number | null, unit: string) {
  if (value == null) return "—";
  return `${value.toFixed(value % 1 === 0 ? 0 : 1)} ${unit}`;
}

function seoulClock(at = new Date()) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    month: "short",
    day: "2-digit",
  }).format(at);
}

export function WeatherPanel({
  live,
  status,
  condition,
  period,
  previewWeather,
  previewPeriod,
  onPreviewWeather,
  onPreviewPeriod,
  onLive,
}: {
  live: WeatherSnapshot | null;
  status: "live" | "preview" | "unavailable";
  condition: WeatherCondition;
  period: DayPeriod;
  previewWeather: WeatherCondition | null;
  previewPeriod: DayPeriod | null;
  onPreviewWeather: (value: WeatherCondition | null) => void;
  onPreviewPeriod: (value: DayPeriod | null) => void;
  onLive: () => void;
}) {
  const badge =
    status === "live" ? "Live Mode" : status === "preview" ? "Preview Mode" : "Data Unavailable";

  return (
    <div className="pointer-events-auto w-[18.5rem] rounded-md bg-ink/82 px-3 py-2.5 text-white shadow">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[13px] font-medium">
            {PERIOD_LABELS[period]} · {WEATHER_LABELS[condition]}
          </p>
          <p className="mt-0.5 text-[11px] text-white/70">
            {live?.simulatedSite
              ? "Asia/Seoul · regional weather · simulated site"
              : "Asia/Seoul · regional weather"}
          </p>
        </div>
        <span
          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${
            status === "live"
              ? "bg-emerald-500/90 text-white"
              : status === "preview"
                ? "bg-amber text-white"
                : "bg-white/20 text-white"
          }`}
        >
          {badge}
        </span>
      </div>
      {status === "preview" ? (
        <p className="mt-1 text-[11px] text-amber-200">Preview is not live time or weather.</p>
      ) : null}
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">
        <div>
          <dt className="text-white/55">Temp</dt>
          <dd>{fmt(live?.temperatureC ?? null, "°C")}</dd>
        </div>
        <div>
          <dt className="text-white/55">Wind</dt>
          <dd>{fmt(live?.windMs ?? null, "m/s")}</dd>
        </div>
        <div>
          <dt className="text-white/55">Humidity</dt>
          <dd>{fmt(live?.humidity ?? null, "%")}</dd>
        </div>
        <div>
          <dt className="text-white/55">Precip</dt>
          <dd>{fmt(live?.rainfallMm ?? null, "mm")}</dd>
        </div>
      </dl>
      <p className="mt-2 text-[11px] text-white/60">
        Seoul {seoulClock()} · updated{" "}
        {live?.fetchedAt
          ? new Intl.DateTimeFormat("en-GB", {
              timeZone: "Asia/Seoul",
              hour: "2-digit",
              minute: "2-digit",
              hourCycle: "h23",
            }).format(new Date(live.fetchedAt))
          : "—"}{" "}
        KST
      </p>
      <p className="mt-0.5 text-[10px] text-white/45">
        {live?.attribution ?? "Korea Meteorological Administration"}
      </p>
      <div className="mt-2 flex flex-wrap gap-1">
        <button
          type="button"
          onClick={onLive}
          className={`rounded px-1.5 py-0.5 text-[10px] ${
            status !== "preview" ? "bg-white text-ink" : "bg-white/15"
          }`}
        >
          Live
        </button>
      </div>
      <p className="mt-1.5 text-[10px] uppercase tracking-wide text-white/45">Period</p>
      <div className="mt-1 flex flex-wrap gap-1">
        {PREVIEW_PERIODS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => onPreviewPeriod(item)}
            className={`rounded px-1.5 py-0.5 text-[10px] ${
              previewPeriod === item ? "bg-white text-ink" : "bg-white/15"
            }`}
          >
            {PERIOD_LABELS[item]}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[10px] uppercase tracking-wide text-white/45">Weather</p>
      <div className="mt-1 flex flex-wrap gap-1">
        {PREVIEW_CONDITIONS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => onPreviewWeather(item)}
            className={`rounded px-1.5 py-0.5 text-[10px] ${
              previewWeather === item ? "bg-white text-ink" : "bg-white/15"
            }`}
          >
            {WEATHER_LABELS[item]}
          </button>
        ))}
      </div>
    </div>
  );
}
