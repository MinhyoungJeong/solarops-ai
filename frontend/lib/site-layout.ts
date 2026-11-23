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

export const DEMO_SITES: DemoSite[] = [
  {
    id: "daejeon-a",
    name: "대전 산업단지 A",
    note: "가상 시뮬레이션 부지. 실제 대전 산업단지 발전소 데이터가 아닙니다.",
  },
  {
    id: "daejeon-b",
    name: "대전 산업단지 B",
    note: "가상 시뮬레이션 부지. 실제 설치 위치가 검증되지 않았습니다.",
  },
  {
    id: "daejeon-c",
    name: "대전 산업단지 C",
    note: "가상 시뮬레이션 부지. 현장 GPS와 연결되지 않았습니다.",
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
    caption: "데모 연결: 갤러리 1471.jpg. 가상 배치 ID와는 별개입니다.",
  },
  S5: {
    galleryPanelId: "PV-9085",
    caption: "데모 연결: 갤러리 9085.jpg. 가상 배치 ID와는 별개입니다.",
  },
  S6: {
    galleryPanelId: "PV-184",
    caption: "데모 연결: 갤러리 184.jpg. 가상 배치 ID와는 별개입니다.",
  },
  S8: {
    galleryPanelId: "PV-639",
    caption: "데모 연결: 갤러리 639.jpg. 가상 배치 ID와는 별개입니다.",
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
