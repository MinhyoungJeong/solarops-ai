import { classifyPeriod } from "./solar";
import type { WeatherCondition, WeatherFieldSource, WeatherSnapshot } from "./weather-types";

const SEOUL = "Asia/Seoul";

export function seoulParts(at = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: SEOUL,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return {
    year: Number(pick("year")),
    month: Number(pick("month")),
    day: Number(pick("day")),
    hour: Number(pick("hour")),
    minute: Number(pick("minute")),
  };
}

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function ymd(year: number, month: number, day: number) {
  return `${year}${pad2(month)}${pad2(day)}`;
}

function addCivilMinutes(parts: ReturnType<typeof seoulParts>, deltaMin: number) {
  const utc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  const next = new Date(utc + deltaMin * 60_000);
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
    hour: next.getUTCHours(),
    minute: next.getUTCMinutes(),
  };
}

/** Ultra-short nowcast: 10-minute slots. Request a slot that should already be published. */
export function latestNcstBase(at = new Date()) {
  const delayed = addCivilMinutes(seoulParts(at), -20);
  const slotted = addCivilMinutes(delayed, -(delayed.minute % 10));
  return {
    base_date: ymd(slotted.year, slotted.month, slotted.day),
    base_time: `${pad2(slotted.hour)}${pad2(slotted.minute)}`,
  };
}

/** Ultra-short forecast: issued at HH30, typically available ~HH45. */
export function latestFcstBase(at = new Date()) {
  const now = seoulParts(at);
  const shifted = now.minute >= 45 ? now : addCivilMinutes(now, -60);
  return {
    base_date: ymd(shifted.year, shifted.month, shifted.day),
    base_time: `${pad2(shifted.hour)}30`,
  };
}

export function solarElevationDeg(at: Date, lat: number, lon: number) {
  const start = Date.UTC(at.getUTCFullYear(), 0, 0);
  const doy = (at.getTime() - start) / 86_400_000;
  const decl = ((23.44 * Math.PI) / 180) * Math.cos(((360 / 365) * (doy + 10) * Math.PI) / 180);
  const utcHours = at.getUTCHours() + at.getUTCMinutes() / 60 + at.getUTCSeconds() / 3600;
  const lst = (utcHours + lon / 15 + 24) % 24;
  const ha = ((lst - 12) * 15 * Math.PI) / 180;
  const latr = (lat * Math.PI) / 180;
  const sinAlt = Math.sin(latr) * Math.sin(decl) + Math.cos(latr) * Math.cos(decl) * Math.cos(ha);
  return (Math.asin(Math.max(-1, Math.min(1, sinAlt))) * 180) / Math.PI;
}

export function isNight(at: Date, lat: number, lon: number) {
  return solarElevationDeg(at, lat, lon) < -0.5;
}

/** Display-only. KMA sentinels such as -998.9 are missing, not a measurement. */
export function displayWeatherNumber(value: number | null | undefined): number | null {
    if (value == null || !Number.isFinite(value)) return null;
    if (value <= -90 || value >= 900) return null;
    return value;
}

export function parseKmaNumber(raw: string | number | undefined | null): number | null {
  if (raw == null) return null;
  const text = String(raw).trim();
  if (!text || text === "강수없음") return 0;
  if (text.includes("미만")) return 0.1;
  const match = text.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const value = Number(match[0]);
  return Number.isFinite(value) ? value : null;
}

export function encodeServiceKey(key: string) {
  const trimmed = key.trim();
  if (/%[0-9A-Fa-f]{2}/.test(trimmed)) return trimmed;
  return encodeURIComponent(trimmed);
}

type NcstItem = { category: string; obsrValue?: string; baseDate?: string; baseTime?: string };
type FcstItem = {
  category: string;
  fcstValue?: string;
  fcstDate?: string;
  fcstTime?: string;
  baseDate?: string;
  baseTime?: string;
};

function pickNcst(items: NcstItem[], category: string) {
  return items.find((item) => item.category === category);
}

function pickNearestFcst(items: FcstItem[], category: string, at = new Date()) {
  const now = seoulParts(at);
  const nowStamp = `${ymd(now.year, now.month, now.day)}${pad2(now.hour)}00`;
  const rows = items.filter((item) => item.category === category && item.fcstDate && item.fcstTime);
  if (rows.length === 0) return undefined;
  const upcoming = rows
    .map((item) => ({ item, stamp: `${item.fcstDate}${item.fcstTime}` }))
    .sort((a, b) => a.stamp.localeCompare(b.stamp));
  return (upcoming.find((row) => row.stamp >= nowStamp) ?? upcoming[upcoming.length - 1]).item;
}

export function mapCondition(input: { sky: number | null; pty: number | null }): WeatherCondition {
  const pty = input.pty ?? 0;
  if (pty === 3 || pty === 7) return "SNOW";
  if (pty === 1 || pty === 2 || pty === 4 || pty === 5 || pty === 6) return "RAIN";
  if (input.sky == null) return "UNKNOWN";
  if (input.sky === 1) return "CLEAR";
  if (input.sky === 3) return "PARTLY_CLOUDY";
  if (input.sky === 4) return "CLOUDY";
  return "UNKNOWN";
}

export function snapshotFromKma(input: {
  siteId: string;
  simulatedSite: boolean;
  regionLabel: string;
  lat: number;
  lon: number;
  nx: number;
  ny: number;
  ncst: NcstItem[] | null;
  fcst: FcstItem[] | null;
  at?: Date;
}): WeatherSnapshot {
  const at = input.at ?? new Date();
  const ncst = input.ncst ?? [];
  const fcst = input.fcst ?? [];
  const tObs = pickNcst(ncst, "T1H");
  const rehObs = pickNcst(ncst, "REH");
  const wsdObs = pickNcst(ncst, "WSD");
  const rn1Obs = pickNcst(ncst, "RN1");
  const ptyObs = pickNcst(ncst, "PTY");
  const skyFcst = pickNearestFcst(fcst, "SKY", at);
  const ptyFcst = pickNearestFcst(fcst, "PTY", at);
  const tFcst = pickNearestFcst(fcst, "T1H", at);

  const source = (obs: unknown, fcstHit: unknown): WeatherFieldSource => {
    if (obs) return "observation";
    if (fcstHit) return "forecast";
    return null;
  };

  const temperatureC = parseKmaNumber(tObs?.obsrValue) ?? parseKmaNumber(tFcst?.fcstValue);
  const humidity = parseKmaNumber(rehObs?.obsrValue);
  const windMs = parseKmaNumber(wsdObs?.obsrValue);
  const rainfallMm = parseKmaNumber(rn1Obs?.obsrValue);
  const pty = parseKmaNumber(ptyObs?.obsrValue) ?? parseKmaNumber(ptyFcst?.fcstValue);
  const sky = parseKmaNumber(skyFcst?.fcstValue);
  const period = classifyPeriod(at, input.lat, input.lon);
  const night = period === "NIGHT";
  const hasCore = Boolean(ncst.length || fcst.length);

  return {
    ok: hasCore,
    siteId: input.siteId,
    simulatedSite: input.simulatedSite,
    regionLabel: input.regionLabel,
    grid: { nx: input.nx, ny: input.ny, lat: input.lat, lon: input.lon },
    condition: hasCore ? mapCondition({ sky, pty }) : "UNKNOWN",
    period,
    night,
    temperatureC,
    humidity,
    windMs,
    rainfallMm,
    sky,
    pty,
    sources: {
      temperature: source(tObs, tFcst),
      humidity: source(rehObs, null),
      wind: source(wsdObs, null),
      rainfall: source(rn1Obs, null),
      sky: skyFcst ? "forecast" : null,
      pty: source(ptyObs, ptyFcst),
    },
    observedAt: tObs?.baseDate && tObs.baseTime ? kmaStamp(tObs.baseDate, tObs.baseTime) : null,
    issued:
      tObs?.baseDate && tObs.baseTime
        ? { date: tObs.baseDate, time: tObs.baseTime }
        : skyFcst?.baseDate && skyFcst.baseTime
          ? { date: skyFcst.baseDate, time: skyFcst.baseTime }
          : null,
    fetchedAt: at.toISOString(),
    attribution: "Korea Meteorological Administration",
    error: hasCore ? null : "No weather payload",
  };
}

function kmaStamp(date: string, time: string) {
  const hh = time.slice(0, 2);
  const mm = time.slice(2, 4) || "00";
  return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T${hh}:${mm}:00+09:00`;
}
