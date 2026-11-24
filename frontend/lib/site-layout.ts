/**
 * UI-only simulated plant. S1–S8 source data is unchanged.
 * Layout IDs (SIM-A-R08-M12) are not gallery panel IDs (PV-1471).
 */

export type SiteId = "daejeon-a" | "daejeon-b" | "daejeon-c";
export type ArrayId = "A" | "B" | "C";
export type GradeFilter = "all" | "A" | "B" | "C" | "review";

export type DemoSite = {
  id: SiteId;
  name: string;
  note: string;
};

export type CircuitPlacement = {
  scenarioId: string;
  locationKnown: false;
};

export type PanelLayoutBind = {
  scenarioId: string;
  array: ArrayId;
  row: number;
  col: number;
};

/** Daejeon city hall area. Sites are simulated; weather is regional, not on-site GPS. */
export const DAEJEON_REF = { lat: 36.350411, lon: 127.384548 };

export const SITE_GEO: Record<
  SiteId,
  { lat: number; lon: number; simulated: true; regionLabel: string }
> = {
  "daejeon-a": { ...DAEJEON_REF, simulated: true, regionLabel: "Daejeon (regional)" },
  "daejeon-b": { ...DAEJEON_REF, simulated: true, regionLabel: "Daejeon (regional)" },
  "daejeon-c": { ...DAEJEON_REF, simulated: true, regionLabel: "Daejeon (regional)" },
};

export const DEMO_SITES: DemoSite[] = [
  {
    id: "daejeon-a",
    name: "Daejeon Site A",
    note: "Simulated site. Not a real Daejeon industrial-park plant.",
  },
  {
    id: "daejeon-b",
    name: "Daejeon Site B",
    note: "가상 시뮬레이션 부지. 실제 설치 위치가 검증되지 않았습니다.",
  },
  {
    id: "daejeon-c",
    name: "Daejeon Site C",
    note: "Simulated site. Not linked to field GPS.",
  },
];

/** Each scenario appears in exactly one demo site. */
export const SITE_SCENARIOS: Record<SiteId, string[]> = {
  "daejeon-a": ["S1", "S3", "S8"],
  "daejeon-b": ["S4", "S5", "S7"],
  "daejeon-c": ["S2", "S6"],
};

/** Panel scenarios only. Circuits stay off the module grid. */
export const PANEL_LAYOUT_BINDS: Record<SiteId, PanelLayoutBind[]> = {
  "daejeon-a": [
    { scenarioId: "S3", array: "A", row: 8, col: 12 },
    { scenarioId: "S8", array: "B", row: 4, col: 22 },
  ],
  "daejeon-b": [
    { scenarioId: "S4", array: "A", row: 6, col: 9 },
    { scenarioId: "S5", array: "C", row: 11, col: 16 },
  ],
  "daejeon-c": [{ scenarioId: "S6", array: "B", row: 14, col: 7 }],
};

export const CIRCUIT_PLACEMENTS: Record<SiteId, CircuitPlacement[]> = {
  "daejeon-a": [{ scenarioId: "S1", locationKnown: false }],
  "daejeon-b": [{ scenarioId: "S7", locationKnown: false }],
  "daejeon-c": [{ scenarioId: "S2", locationKnown: false }],
};

/**
 * Explicit demo thermal links only. Matching asset IDs is not enough.
 * S4 uses a virtual electrical bind to another image and is left unmapped.
 */
export const DEMO_THERMAL_LINKS: Record<
  string,
  { galleryPanelId: string; caption: string }
> = {
  S3: {
    galleryPanelId: "PV-1471",
    caption: "Demo link: gallery 1471.jpg. Separate from the virtual layout ID.",
  },
  S5: {
    galleryPanelId: "PV-9085",
    caption: "Demo link: gallery 9085.jpg. Separate from the virtual layout ID.",
  },
  S6: {
    galleryPanelId: "PV-184",
    caption: "Demo link: gallery 184.jpg. Separate from the virtual layout ID.",
  },
  S8: {
    galleryPanelId: "PV-639",
    caption: "Demo link: gallery 639.jpg. Separate from the virtual layout ID.",
  },
};

export function siteById(id: SiteId) {
  return DEMO_SITES.find((site) => site.id === id) ?? DEMO_SITES[0];
}

export function layoutBindForScenario(siteId: SiteId, scenarioId: string) {
  return PANEL_LAYOUT_BINDS[siteId].find((item) => item.scenarioId === scenarioId);
}

export function displayAssetId(assetId: string) {
  return assetId.replace(/^panel:/, "").replace(/^circuit:/, "");
}

export function layoutId(array: ArrayId, row: number, col: number) {
  return `SIM-${array}-R${String(row).padStart(2, "0")}-M${String(col).padStart(2, "0")}`;
}
