import { SITE_GEO, type SiteId } from "./site-layout";
import { latLonToGrid } from "./weather-grid";
import { classifyPeriod } from "./solar";
import {
  encodeServiceKey,
  latestFcstBase,
  latestNcstBase,
  snapshotFromKma,
} from "./weather-logic";
import type { WeatherSnapshot } from "./weather-types";

const BASE = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0";
const TTL_MS = 10 * 60 * 1000;
const ERROR_TTL_MS = 2 * 60 * 1000;

type CacheEntry = { expires: number; snapshot: WeatherSnapshot };
const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<WeatherSnapshot>>();

function serviceKey() {
  return process.env.KMA_WEATHER_API_KEY?.trim() ?? "";
}

function kmaUrl(path: string, params: Record<string, string>) {
  const key = serviceKey();
  const search = new URLSearchParams(params);
  return `${BASE}${path}?serviceKey=${encodeServiceKey(key)}&${search.toString()}`;
}

function itemsFromBody(payload: unknown): unknown[] {
  if (!payload || typeof payload !== "object") return [];
  const response = (payload as { response?: { header?: { resultCode?: string }; body?: { items?: { item?: unknown } } } })
    .response;
  const code = response?.header?.resultCode;
  if (code && code !== "00") return [];
  const item = response?.body?.items?.item;
  if (!item) return [];
  return Array.isArray(item) ? item : [item];
}

async function kmaGet(path: string, params: Record<string, string>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(kmaUrl(path, params), {
      signal: controller.signal,
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as unknown;
    return itemsFromBody(json);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function getSiteWeather(siteId: SiteId): Promise<WeatherSnapshot> {
  const geo = SITE_GEO[siteId];
  const grid = latLonToGrid(geo.lat, geo.lon);
  const cacheKey = `${grid.nx},${grid.ny}`;
  const hit = cache.get(cacheKey);
  if (hit && hit.expires > Date.now()) {
    return { ...hit.snapshot, siteId, simulatedSite: geo.simulated, regionLabel: geo.regionLabel };
  }
  const pending = inflight.get(cacheKey);
  if (pending) {
    const snapshot = await pending;
    return { ...snapshot, siteId, simulatedSite: geo.simulated, regionLabel: geo.regionLabel };
  }

  const job = (async () => {
    if (!serviceKey()) {
      return emptySnapshot(siteId, geo, grid, "Weather service is not configured");
    }
    const ncstBase = latestNcstBase();
    const fcstBase = latestFcstBase();
    const common = {
      pageNo: "1",
      dataType: "JSON",
      nx: String(grid.nx),
      ny: String(grid.ny),
    };
    const [ncst, fcst] = await Promise.all([
      kmaGet("/getUltraSrtNcst", {
        ...common,
        numOfRows: "20",
        base_date: ncstBase.base_date,
        base_time: ncstBase.base_time,
      }),
      kmaGet("/getUltraSrtFcst", {
        ...common,
        numOfRows: "80",
        base_date: fcstBase.base_date,
        base_time: fcstBase.base_time,
      }),
    ]);
    const snapshot = snapshotFromKma({
      siteId,
      simulatedSite: geo.simulated,
      regionLabel: geo.regionLabel,
      lat: geo.lat,
      lon: geo.lon,
      nx: grid.nx,
      ny: grid.ny,
      ncst: ncst as never,
      fcst: fcst as never,
    });
    if (!snapshot.ok) {
      snapshot.error = "KMA returned no usable observation or forecast";
    }
    cache.set(cacheKey, {
      expires: Date.now() + (snapshot.ok ? TTL_MS : ERROR_TTL_MS),
      snapshot,
    });
    return snapshot;
  })();

  inflight.set(cacheKey, job);
  try {
    const snapshot = await job;
    return { ...snapshot, siteId, simulatedSite: geo.simulated, regionLabel: geo.regionLabel };
  } finally {
    inflight.delete(cacheKey);
  }
}

function emptySnapshot(
  siteId: string,
  geo: (typeof SITE_GEO)[SiteId],
  grid: { nx: number; ny: number },
  error: string,
): WeatherSnapshot {
  const period = classifyPeriod(new Date(), geo.lat, geo.lon);
  return {
    ok: false,
    siteId,
    simulatedSite: geo.simulated,
    regionLabel: geo.regionLabel,
    grid: { ...grid, lat: geo.lat, lon: geo.lon },
    condition: "UNKNOWN",
    period,
    night: period === "NIGHT",
    temperatureC: null,
    humidity: null,
    windMs: null,
    rainfallMm: null,
    sky: null,
    pty: null,
    sources: {
      temperature: null,
      humidity: null,
      wind: null,
      rainfall: null,
      sky: null,
      pty: null,
    },
    observedAt: null,
    issued: null,
    fetchedAt: new Date().toISOString(),
    attribution: "Korea Meteorological Administration",
    error,
  };
}
