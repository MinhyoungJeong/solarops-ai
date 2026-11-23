import * as SunCalc from "suncalc";

export type DayPeriod = "DAWN" | "DAY" | "DUSK" | "NIGHT";

export const PERIOD_LABELS: Record<DayPeriod, string> = {
  DAWN: "Dawn",
  DAY: "Day",
  DUSK: "Dusk",
  NIGHT: "Night",
};

export const PREVIEW_PERIODS: DayPeriod[] = ["DAWN", "DAY", "DUSK", "NIGHT"];

export type SolarState = {
  period: DayPeriod;
  altitudeDeg: number;
  azimuthDeg: number;
  sun: [number, number, number];
};

const SUN_DIST = 92;
const MOON_DIST = 248;
const DEG = Math.PI / 180;

export type MoonState = {
  position: [number, number, number];
  altitudeDeg: number;
  fraction: number;
  phase: number;
  visible: boolean;
  sunDir: [number, number, number];
};

/** Scene vector: +Y up, +Z south, +X east. SunCalc v2 azimuth is clockwise from north, in degrees. */
function skyVector(altitudeDeg: number, azimuthDeg: number, dist: number): [number, number, number] {
  const alt = Math.max(altitudeDeg, 0.8) * DEG;
  const az = (azimuthDeg - 180) * DEG;
  return [
    Math.sin(az) * Math.cos(alt) * dist,
    Math.sin(alt) * dist,
    Math.cos(az) * Math.cos(alt) * dist,
  ];
}

function skyDir(altitudeDeg: number, azimuthDeg: number): [number, number, number] {
  const alt = altitudeDeg * DEG;
  const az = (azimuthDeg - 180) * DEG;
  return [
    Math.sin(az) * Math.cos(alt),
    Math.sin(alt),
    Math.cos(az) * Math.cos(alt),
  ];
}

function previewVector(altitudeRad: number, azimuthFromSouthRad: number): [number, number, number] {
  const alt = Math.max(altitudeRad, 0.06);
  return [
    Math.sin(azimuthFromSouthRad) * Math.cos(alt) * SUN_DIST,
    Math.sin(alt) * SUN_DIST,
    Math.cos(azimuthFromSouthRad) * Math.cos(alt) * SUN_DIST,
  ];
}

export function classifyPeriod(at: Date, lat: number, lon: number): DayPeriod {
  const times = SunCalc.getTimes(at, lat, lon);
  const t = at.getTime();
  const dawn = times.dawn?.getTime();
  const dusk = times.dusk?.getTime();
  const morningGold = times.goldenHourEnd?.getTime();
  const eveningGold = times.goldenHour?.getTime();
  if (dawn == null || dusk == null) {
    const alt = SunCalc.getPosition(at, lat, lon).altitude;
    if (alt < -6) return "NIGHT";
    if (alt < 6) return SunCalc.getPosition(at, lat, lon).azimuth < 180 ? "DAWN" : "DUSK";
    return "DAY";
  }
  if (t < dawn || t >= dusk) return "NIGHT";
  if (morningGold != null && t < morningGold) return "DAWN";
  if (eveningGold != null && t < eveningGold) return "DAY";
  return "DUSK";
}

export function getSolarState(at: Date, lat: number, lon: number): SolarState {
  const pos = SunCalc.getPosition(at, lat, lon);
  const period = classifyPeriod(at, lat, lon);
  const altitudeDeg = pos.altitude;
  const azimuthDeg = pos.azimuth;
  if (period === "NIGHT") {
    return {
      period,
      altitudeDeg,
      azimuthDeg,
      sun: [-26, 44, -18],
    };
  }
  return {
    period,
    altitudeDeg,
    azimuthDeg,
    sun: skyVector(pos.altitude, pos.azimuth, SUN_DIST),
  };
}

export function nightReferenceDate(at: Date, lat: number, lon: number): Date {
  const times = SunCalc.getTimes(at, lat, lon);
  const nadir = times.nadir;
  if (nadir && !Number.isNaN(nadir.getTime())) return nadir;
  const fallback = new Date(at);
  fallback.setHours(23, 20, 0, 0);
  return fallback;
}

export function getMoonState(at: Date, lat: number, lon: number): MoonState {
  const pos = SunCalc.getMoonPosition(at, lat, lon);
  const illum = SunCalc.getMoonIllumination(at);
  const sun = SunCalc.getPosition(at, lat, lon);
  const visible = pos.altitude > -1.2;
  const displayAlt = 16 + Math.min(Math.max(pos.altitude, 0), 70) * (5 / 70);
  const displayAz = 42 + Math.sin(pos.azimuth * DEG) * 22;
  return {
    position: skyVector(displayAlt, displayAz, MOON_DIST),
    altitudeDeg: pos.altitude,
    fraction: illum.fraction,
    phase: illum.phase,
    visible,
    sunDir: skyDir(sun.altitude, sun.azimuth),
  };
}

/** Representative sun for Preview Mode. Not live solar geometry. */
export function previewSolar(period: DayPeriod): SolarState {
  switch (period) {
    case "DAWN":
      return { period, altitudeDeg: 4, azimuthDeg: 80, sun: previewVector(0.08, -1.35) };
    case "DAY":
      return { period, altitudeDeg: 42, azimuthDeg: 190, sun: previewVector(0.73, 0.18) };
    case "DUSK":
      return { period, altitudeDeg: 5, azimuthDeg: 280, sun: previewVector(0.09, 1.35) };
    default:
      return { period: "NIGHT", altitudeDeg: -28, azimuthDeg: 160, sun: [-26, 44, -18] };
  }
}
