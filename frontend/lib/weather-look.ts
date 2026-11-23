import type { DayPeriod } from "./solar";
import type { WeatherCondition } from "./weather-types";

export type WeatherLook = {
  sky: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  fog: string;
  fogNear: number;
  fogFar: number;
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  dir: number;
  ambient: number;
  sun: [number, number, number];
  wet: number;
  precip: "none" | "rain" | "snow";
  clouds: number;
  cloudColor: string;
  groundDark: number;
  hillNear: string;
  hillFar: string;
};

export const DEFAULT_LOOK: WeatherLook = {
  sky: "#7eb7dc",
  skyTop: "#7eb7dc",
  skyMid: "#8eb8d2",
  skyHorizon: "#c5d8e6",
  fog: "#c5d8e6",
  fogNear: 110,
  fogFar: 280,
  hemiSky: "#e7eef4",
  hemiGround: "#8a7a62",
  hemi: 0.78,
  dir: 1.4,
  ambient: 0.18,
  sun: [55, 68, 28],
  wet: 0,
  precip: "none",
  clouds: 0,
  cloudColor: "#dfe5ea",
  groundDark: 0,
  hillNear: "#c5d2b8",
  hillFar: "#b4c2bc",
};

type WeatherBase = Pick<
  WeatherLook,
  "sky" | "fog" | "fogNear" | "fogFar" | "hemiSky" | "hemiGround" | "hemi" | "dir" | "ambient" | "wet" | "precip" | "clouds"
>;

const WEATHER_BASE: Record<WeatherCondition, WeatherBase> = {
  CLEAR: {
    sky: "#7eb7dc",
    fog: "#c5d8e6",
    fogNear: 150,
    fogFar: 380,
    hemiSky: "#e8f3fb",
    hemiGround: "#9a8a6e",
    hemi: 0.92,
    dir: 1.45,
    ambient: 0.2,
    wet: 0,
    precip: "none",
    clouds: 0.08,
  },
  PARTLY_CLOUDY: {
    sky: "#8eabc0",
    fog: "#c7cfc8",
    fogNear: 120,
    fogFar: 290,
    hemiSky: "#e4edf2",
    hemiGround: "#8a7a62",
    hemi: 0.82,
    dir: 1.12,
    ambient: 0.24,
    wet: 0,
    precip: "none",
    clouds: 0.45,
  },
  CLOUDY: {
    sky: "#8b9198",
    fog: "#a8adb3",
    fogNear: 80,
    fogFar: 260,
    hemiSky: "#d5dae0",
    hemiGround: "#7a7368",
    hemi: 0.7,
    dir: 0.52,
    ambient: 0.34,
    wet: 0.08,
    precip: "none",
    clouds: 0.85,
  },
  RAIN: {
    sky: "#6d737a",
    fog: "#8a9096",
    fogNear: 55,
    fogFar: 210,
    hemiSky: "#c5ccd2",
    hemiGround: "#6e675c",
    hemi: 0.52,
    dir: 0.32,
    ambient: 0.28,
    wet: 0.72,
    precip: "rain",
    clouds: 0.95,
  },
  SNOW: {
    sky: "#9aa3ad",
    fog: "#c5ccd3",
    fogNear: 80,
    fogFar: 220,
    hemiSky: "#e4e9ee",
    hemiGround: "#8a8580",
    hemi: 0.62,
    dir: 0.42,
    ambient: 0.32,
    wet: 0.2,
    precip: "snow",
    clouds: 0.9,
  },
  UNKNOWN: {
    sky: "#c5c0ae",
    fog: "#c5c0ae",
    fogNear: 110,
    fogFar: 280,
    hemiSky: "#e7eef4",
    hemiGround: "#8a7a62",
    hemi: 0.78,
    dir: 1.1,
    ambient: 0.2,
    wet: 0,
    precip: "none",
    clouds: 0.2,
  },
};

type PeriodTint = {
  sky: string;
  fog: string;
  hemiSky: string;
  mix: number;
  dirMul: number;
  hemiMul: number;
  ambientMul: number;
};

const PERIOD_TINT: Record<DayPeriod, PeriodTint> = {
  DAWN: {
    sky: "#f0b7a0",
    fog: "#e7c4c8",
    hemiSky: "#ffd4c2",
    mix: 0.42,
    dirMul: 0.72,
    hemiMul: 0.9,
    ambientMul: 0.85,
  },
  DAY: {
    sky: "#7eb7dc",
    fog: "#c5d8e6",
    hemiSky: "#e8f3fb",
    mix: 0,
    dirMul: 1,
    hemiMul: 1,
    ambientMul: 1,
  },
  DUSK: {
    sky: "#e07a3a",
    fog: "#c88868",
    hemiSky: "#ffb07a",
    mix: 0.48,
    dirMul: 0.62,
    hemiMul: 0.82,
    ambientMul: 0.78,
  },
  NIGHT: {
    sky: "#030712",
    fog: "#172B46",
    hemiSky: "#1a3050",
    mix: 1,
    dirMul: 0.02,
    hemiMul: 0.22,
    ambientMul: 0.22,
  },
};

function mixHex(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => {
    const va = (pa >> shift) & 255;
    const vb = (pb >> shift) & 255;
    return Math.round(va + (vb - va) * t);
  };
  const hex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${hex(ch(16))}${hex(ch(8))}${hex(ch(0))}`;
}

export function composeLook(
  condition: WeatherCondition,
  period: DayPeriod,
  sun: [number, number, number],
): WeatherLook {
  const weather = WEATHER_BASE[condition] ?? WEATHER_BASE.UNKNOWN;
  const tint = PERIOD_TINT[period];
  const overcast = condition === "CLOUDY" || condition === "RAIN" || condition === "SNOW";

  if (period === "NIGHT") {
    const horizon = overcast ? "#0d1828" : "#172B46";
    const mid = overcast ? "#0a1424" : "#0B1730";
    return {
      sky: "#030712",
      skyTop: "#030712",
      skyMid: mid,
      skyHorizon: horizon,
      fog: horizon,
      fogNear: overcast ? 55 : 90,
      fogFar: overcast ? 240 : 280,
      hemiSky: "#1e3554",
      hemiGround: "#0e1822",
      hemi: 0.24,
      dir: 0.028,
      ambient: 0.08,
      sun,
      wet: weather.wet,
      precip: weather.precip,
      clouds: overcast ? 0.62 : condition === "CLEAR" ? 0.12 : 0.28,
      cloudColor: overcast ? "#2a3648" : "#3a4a5e",
      groundDark: 0.58,
      hillNear: overcast ? "#2a3544" : "#3a4658",
      hillFar: overcast ? "#1c2734" : "#2a3548",
    };
  }

  const mix = condition === "RAIN" || condition === "SNOW" ? Math.min(0.72, tint.mix) : tint.mix;
  const sky = mixHex(weather.sky, tint.sky, mix);
  const fog = mixHex(weather.fog, tint.fog, mix);
  return {
    sky,
    skyTop: sky,
    skyMid: mixHex(sky, fog, 0.35),
    skyHorizon: fog,
    fog,
    fogNear: weather.fogNear,
    fogFar: weather.fogFar,
    hemiSky: mixHex(weather.hemiSky, tint.hemiSky, mix),
    hemiGround: weather.hemiGround,
    hemi: weather.hemi * tint.hemiMul,
    dir: weather.dir * tint.dirMul,
    ambient: weather.ambient * tint.ambientMul,
    sun,
    wet: weather.wet,
    precip: weather.precip,
    clouds: weather.clouds,
    cloudColor: "#dfe5ea",
    groundDark: period === "DUSK" ? 0.22 : period === "DAWN" ? 0.12 : 0,
    hillNear:
      condition === "SNOW"
        ? "#d4dce4"
        : period === "DUSK"
          ? "#c4b496"
          : period === "DAWN"
            ? "#a8b7b6"
            : "#c3d2b6",
    hillFar:
      condition === "SNOW"
        ? "#c5d0d8"
        : period === "DUSK"
          ? "#b09a86"
          : period === "DAWN"
            ? "#9aadb4"
            : "#b0c0bc",
  };
}
