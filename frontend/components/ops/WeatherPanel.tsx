"use client";

import { useI18n } from "@/lib/i18n";
import { PREVIEW_PERIODS, type DayPeriod } from "@/lib/solar";
import { displayWeatherNumber } from "@/lib/weather-logic";
import {
  PREVIEW_CONDITIONS,
  type WeatherCondition,
  type WeatherSnapshot,
} from "@/lib/weather-types";
import { WeatherIcon } from "@/components/ops/WeatherIcon";

function fmt(value: number | null, unit: string) {
  const usable = displayWeatherNumber(value);
  if (usable == null) return "N/A";
  return `${usable.toFixed(usable % 1 === 0 ? 0 : 1)} ${unit}`;
}

function seoulClock(at = new Date(), locale = "en-GB") {
  return new Intl.DateTimeFormat(locale, {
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
  const { t, lang } = useI18n();
  const badge =
    status === "live" ? t("weather.liveMode") : status === "preview" ? t("weather.previewMode") : t("weather.unavailable");

  return (
    <div className="pointer-events-auto w-[18.5rem] rounded-md bg-ink/82 px-3 py-2.5 text-white shadow">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <WeatherIcon condition={condition} period={period} size={26} surface="dark" />
          <div className="min-w-0">
            <p className="text-[13px] font-medium">
              {t(`period.${period}`)} · {t(`cond.${condition}`)}
            </p>
            <p className="mt-0.5 text-[11px] text-white/70">
              {live?.simulatedSite ? t("weather.regionalSim") : t("weather.regional")}
            </p>
          </div>
        </div>
        <span
          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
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
        <p className="mt-1 text-[11px] text-amber-200">{t("weather.previewNote")}</p>
      ) : null}
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">
        <div>
          <dt className="text-white/55">{t("weather.temp")}</dt>
          <dd className="tabular-nums">{fmt(live?.temperatureC ?? null, "°C")}</dd>
        </div>
        <div>
          <dt className="text-white/55">{t("weather.wind")}</dt>
          <dd className="tabular-nums">{fmt(live?.windMs ?? null, "m/s")}</dd>
        </div>
        <div>
          <dt className="text-white/55">{t("weather.humidity")}</dt>
          <dd className="tabular-nums">{fmt(live?.humidity ?? null, "%")}</dd>
        </div>
        <div>
          <dt className="text-white/55">{t("weather.precip")}</dt>
          <dd className="tabular-nums">{fmt(live?.rainfallMm ?? null, "mm")}</dd>
        </div>
      </dl>
      <p className="mt-2 text-[11px] text-white/60">
        {t("weather.updated", {
          clock: seoulClock(new Date(), lang === "ko" ? "ko-KR" : "en-GB"),
          time: live?.fetchedAt
            ? new Intl.DateTimeFormat(lang === "ko" ? "ko-KR" : "en-GB", {
                timeZone: "Asia/Seoul",
                hour: "2-digit",
                minute: "2-digit",
                hourCycle: "h23",
              }).format(new Date(live.fetchedAt))
            : "—",
        })}
      </p>
      <p className="mt-0.5 text-[10px] text-white/45">
        {!live?.attribution || live.attribution === "Korea Meteorological Administration"
          ? t("weather.source")
          : live.attribution}
      </p>
      <div className="mt-2 flex flex-wrap gap-1">
        <button
          type="button"
          onClick={onLive}
          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
            status !== "preview" ? "bg-white text-ink" : "bg-white/15"
          }`}
        >
          {t("weather.live")}
        </button>
      </div>
      <p className="mt-1.5 text-[10px] uppercase tracking-wide text-white/45">{t("weather.period")}</p>
      <div className="mt-1 flex flex-wrap gap-1">
        {PREVIEW_PERIODS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => onPreviewPeriod(item)}
            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
              previewPeriod === item ? "bg-white text-ink" : "bg-white/15"
            }`}
          >
            {t(`period.${item}`)}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[10px] uppercase tracking-wide text-white/45">{t("weather.weather")}</p>
      <div className="mt-1 flex flex-wrap gap-1">
        {PREVIEW_CONDITIONS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => onPreviewWeather(item)}
            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
              previewWeather === item ? "bg-white text-ink" : "bg-white/15"
            }`}
          >
            {t(`cond.${item}`)}
          </button>
        ))}
      </div>
    </div>
  );
}
