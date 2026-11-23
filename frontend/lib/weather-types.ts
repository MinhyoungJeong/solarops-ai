import type { DayPeriod } from "./solar";

export type WeatherCondition = "CLEAR" | "PARTLY_CLOUDY" | "CLOUDY" | "RAIN" | "SNOW" | "UNKNOWN";

export type WeatherFieldSource = "observation" | "forecast" | null;

export type WeatherSnapshot = {
  ok: boolean;
  siteId: string;
  simulatedSite: boolean;
  regionLabel: string;
  grid: { nx: number; ny: number; lat: number; lon: number };
  condition: WeatherCondition;
  period: DayPeriod;
  night: boolean;
  temperatureC: number | null;
  humidity: number | null;
  windMs: number | null;
  rainfallMm: number | null;
  sky: number | null;
  pty: number | null;
  sources: {
    temperature: WeatherFieldSource;
    humidity: WeatherFieldSource;
    wind: WeatherFieldSource;
    rainfall: WeatherFieldSource;
    sky: WeatherFieldSource;
    pty: WeatherFieldSource;
  };
  observedAt: string | null;
  issued: { date: string; time: string } | null;
  fetchedAt: string;
  attribution: string;
  error: string | null;
};

export const WEATHER_LABELS: Record<WeatherCondition, string> = {
  CLEAR: "Clear",
  PARTLY_CLOUDY: "Partly cloudy",
  CLOUDY: "Cloudy",
  RAIN: "Rain",
  SNOW: "Snow",
  UNKNOWN: "Unknown",
};

export const PREVIEW_CONDITIONS: WeatherCondition[] = [
  "CLEAR",
  "PARTLY_CLOUDY",
  "CLOUDY",
  "RAIN",
  "SNOW",
];
