"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { SITE_GEO, type SiteId } from "@/lib/site-layout";
import {
  getMoonState,
  getSolarState,
  nightReferenceDate,
  previewSolar,
  type DayPeriod,
  type SolarState,
} from "@/lib/solar";
import type { WeatherCondition, WeatherSnapshot } from "@/lib/weather-types";

const WEATHER_POLL_MS = 10 * 60 * 1000;
const SUN_POLL_MS = 60 * 1000;

export function useSiteWeather(siteId: SiteId) {
  const geo = SITE_GEO[siteId];
  const [live, setLive] = useState<WeatherSnapshot | null>(null);
  const [lastGood, setLastGood] = useState<WeatherSnapshot | null>(null);
  const [previewWeather, setPreviewWeather] = useState<WeatherCondition | null>(null);
  const [previewPeriod, setPreviewPeriod] = useState<DayPeriod | null>(null);
  const [clock, setClock] = useState(() => new Date());

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/weather?site=${siteId}`, { cache: "no-store" });
      const data = (await res.json()) as WeatherSnapshot;
      if (data.ok) {
        setLastGood(data);
        setLive(data);
        return;
      }
      setLive(data);
    } catch {
      setLive((current) => current);
    }
  }, [siteId]);

  useEffect(() => {
    setLive(null);
    setLastGood(null);
    setPreviewWeather(null);
    setPreviewPeriod(null);
    void load();
    const id = window.setInterval(() => void load(), WEATHER_POLL_MS);
    return () => window.clearInterval(id);
  }, [load, siteId]);

  useEffect(() => {
    setClock(new Date());
    const id = window.setInterval(() => setClock(new Date()), SUN_POLL_MS);
    return () => window.clearInterval(id);
  }, [siteId]);

  const snapshot = live?.ok ? live : lastGood;
  const liveSolar = useMemo(
    () => getSolarState(clock, geo.lat, geo.lon),
    [clock, geo.lat, geo.lon],
  );
  const solar: SolarState = previewPeriod ? previewSolar(previewPeriod) : liveSolar;
  const moon = useMemo(() => {
    const at =
      solar.period === "NIGHT" && liveSolar.period !== "NIGHT"
        ? nightReferenceDate(clock, geo.lat, geo.lon)
        : clock;
    return getMoonState(at, geo.lat, geo.lon);
  }, [clock, geo.lat, geo.lon, liveSolar.period, solar.period]);
  const condition: WeatherCondition = previewWeather ?? snapshot?.condition ?? "UNKNOWN";
  const previewing = previewWeather != null || previewPeriod != null;
  const status = previewing ? "preview" : snapshot?.ok ? "live" : "unavailable";

  const clearPreview = () => {
    setPreviewWeather(null);
    setPreviewPeriod(null);
  };

  return {
    live: snapshot ?? live,
    status: status as "live" | "preview" | "unavailable",
    condition,
    period: solar.period,
    solar,
    moon,
    previewWeather,
    previewPeriod,
    setPreviewWeather,
    setPreviewPeriod,
    clearPreview,
    refresh: load,
  };
}

export type SiteWeather = ReturnType<typeof useSiteWeather>;
