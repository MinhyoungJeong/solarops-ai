/**
 * UI-only simulated plant. S1–S8 source data is unchanged.
 * Layout IDs (SIM-A-R08-M12) are not gallery panel IDs (PV-1471).
 */

import demoSites from "./demo-sites.json";

export type SiteId = "daejeon-a" | "daejeon-b" | "daejeon-c" | "priority-demo";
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
  "priority-demo": { ...DAEJEON_REF, simulated: true, regionLabel: "Daejeon (regional)" },
};

export const DEMO_SITES: DemoSite[] = [
  {
    id: "daejeon-a",
    name: "Daejeon Site A",
    note: "Safety Management. Simulated site, not a measured plant.",
  },
  {
    id: "daejeon-b",
    name: "Daejeon Site B",
    note: "AI Diagnosis. Simulated site. Thermal images are linked for demonstration.",
  },
  {
    id: "daejeon-c",
    name: "Daejeon Site C",
    note: "Inspection Prioritization. Simulated site, not linked to field GPS.",
  },
  {
    id: "priority-demo",
    name: "Priority Demo",
    note: "Integrated view of the same Site A, B, and C demonstration assets.",
  },
];

/** Priority Demo repeats the thematic scenario ids. Each id appears once per site. */
export const SITE_SCENARIOS: Record<SiteId, string[]> = demoSites;

/** Panel scenarios only. Circuits stay off the module grid. */
export const PANEL_LAYOUT_BINDS: Record<SiteId, PanelLayoutBind[]> = {
  "daejeon-a": [
    { scenarioId: "S3", array: "A", row: 8, col: 8 },
    { scenarioId: "S4", array: "A", row: 8, col: 14 },
    { scenarioId: "S5", array: "B", row: 6, col: 8 },
  ],
  "daejeon-b": [
    { scenarioId: "D-CM", array: "A", row: 2, col: 4 },
    { scenarioId: "D-VG", array: "A", row: 2, col: 10 },
    { scenarioId: "B-817", array: "A", row: 5, col: 4 },
    { scenarioId: "B-2081", array: "A", row: 5, col: 10 },
    { scenarioId: "B-4662", array: "A", row: 5, col: 16 },
    { scenarioId: "B-3958", array: "A", row: 8, col: 4 },
    { scenarioId: "S6", array: "A", row: 8, col: 10 },
    { scenarioId: "B-6225", array: "A", row: 8, col: 16 },
    { scenarioId: "B-951", array: "A", row: 11, col: 6 },
    { scenarioId: "B-945", array: "A", row: 11, col: 12 },
    { scenarioId: "B-4886", array: "A", row: 14, col: 4 },
    { scenarioId: "B-3757", array: "A", row: 14, col: 10 },
    { scenarioId: "B-3773", array: "A", row: 14, col: 16 },
  ],
  "daejeon-c": [
    { scenarioId: "C-SOIL-OC", array: "A", row: 3, col: 4 },
    { scenarioId: "C-NA-OC", array: "A", row: 3, col: 10 },
    { scenarioId: "D-CR", array: "A", row: 6, col: 4 },
    { scenarioId: "D-OFF", array: "A", row: 6, col: 10 },
    { scenarioId: "D-HS", array: "A", row: 9, col: 4 },
    { scenarioId: "D-SH", array: "A", row: 9, col: 10 },
  ],
  "priority-demo": [
    { scenarioId: "S3", array: "A", row: 3, col: 4 },
    { scenarioId: "S4", array: "A", row: 3, col: 10 },
    { scenarioId: "S5", array: "A", row: 3, col: 16 },
    { scenarioId: "D-CM", array: "A", row: 7, col: 4 },
    { scenarioId: "D-VG", array: "A", row: 7, col: 10 },
    { scenarioId: "B-817", array: "A", row: 7, col: 16 },
    { scenarioId: "B-2081", array: "A", row: 11, col: 4 },
    { scenarioId: "B-4662", array: "A", row: 11, col: 10 },
    { scenarioId: "B-3958", array: "A", row: 11, col: 16 },
    { scenarioId: "S6", array: "B", row: 4, col: 4 },
    { scenarioId: "B-6225", array: "B", row: 4, col: 12 },
    { scenarioId: "B-951", array: "B", row: 4, col: 20 },
    { scenarioId: "B-945", array: "B", row: 8, col: 4 },
    { scenarioId: "C-SOIL-OC", array: "B", row: 8, col: 12 },
    { scenarioId: "C-NA-OC", array: "B", row: 8, col: 20 },
    { scenarioId: "D-CR", array: "C", row: 4, col: 4 },
    { scenarioId: "D-OFF", array: "C", row: 4, col: 12 },
    { scenarioId: "D-HS", array: "C", row: 8, col: 4 },
    { scenarioId: "D-SH", array: "C", row: 8, col: 12 },
    { scenarioId: "B-4886", array: "C", row: 12, col: 4 },
    { scenarioId: "B-3757", array: "C", row: 12, col: 12 },
    { scenarioId: "B-3773", array: "C", row: 12, col: 20 },
  ],
};

export const CIRCUIT_PLACEMENTS: Record<SiteId, CircuitPlacement[]> = {
  "daejeon-a": [
    { scenarioId: "S1", locationKnown: false },
    { scenarioId: "A-ARC-150N", locationKnown: false },
    { scenarioId: "S7", locationKnown: false },
    { scenarioId: "S2", locationKnown: false },
    { scenarioId: "A-ARC-NEG", locationKnown: false },
  ],
  "daejeon-b": [],
  "daejeon-c": [],
  "priority-demo": [
    { scenarioId: "S1", locationKnown: false },
    { scenarioId: "A-ARC-150N", locationKnown: false },
    { scenarioId: "S7", locationKnown: false },
    { scenarioId: "S2", locationKnown: false },
    { scenarioId: "A-ARC-NEG", locationKnown: false },
  ],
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
