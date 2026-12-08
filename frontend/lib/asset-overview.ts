import { getPlant } from "@/lib/plant-geometry";
import { displayAssetId } from "@/lib/site-layout";
import type { InspectionQueue, WorklistItem } from "@/lib/types";

export const OVERVIEW_SITES = ["daejeon-a", "daejeon-b", "daejeon-c"] as const;
export type OverviewSiteId = (typeof OVERVIEW_SITES)[number];
export type OverviewSiteFilter = "all" | OverviewSiteId;
export type OverviewStatusFilter = "all" | "normal" | "inspection" | "review" | "urgent" | "excluded";

export const OVERVIEW_PAGE_SIZE = 25;

export type OverviewRow = {
  key: string;
  siteId: OverviewSiteId;
  assetId: string;
  assetType: "panel" | "circuit";
  kind: "worklist" | "normal";
  queue: InspectionQueue | null;
  item: WorklistItem | null;
};

const STATUS_ORDER: Record<string, number> = {
  urgent: 0,
  inspection: 1,
  review: 2,
  excluded: 3,
  normal: 4,
};

export function overviewRows(bySite: Record<OverviewSiteId, WorklistItem[]>): OverviewRow[] {
  const rows: OverviewRow[] = [];
  for (const siteId of OVERVIEW_SITES) {
    const items = bySite[siteId] ?? [];
    for (const item of items) {
      if (item.asset_type === "circuit") {
        if (item.queue !== "urgent") continue;
        rows.push(worklistRow(siteId, item, "circuit"));
        continue;
      }
      if (item.asset_type !== "panel") continue;
      rows.push(worklistRow(siteId, item, "panel"));
    }
    for (const cell of getPlant(siteId).cells) {
      if (cell.scenarioId) continue;
      rows.push({
        key: `${siteId}:${cell.layoutId}`,
        siteId,
        assetId: cell.layoutId,
        assetType: "panel",
        kind: "normal",
        queue: null,
        item: null,
      });
    }
  }
  return rows.sort((a, b) => {
    const site = OVERVIEW_SITES.indexOf(a.siteId) - OVERVIEW_SITES.indexOf(b.siteId);
    if (site !== 0) return site;
    const rank = rankOf(a) - rankOf(b);
    if (rank !== 0) return rank;
    return a.assetId.localeCompare(b.assetId);
  });
}

function worklistRow(siteId: OverviewSiteId, item: WorklistItem, assetType: "panel" | "circuit"): OverviewRow {
  return {
    key: `${siteId}:${item.scenario_id}`,
    siteId,
    assetId: displayAssetId(item.asset_id),
    assetType,
    kind: "worklist",
    queue: item.queue,
    item,
  };
}

function rankOf(row: OverviewRow) {
  if (row.kind === "normal") return STATUS_ORDER.normal;
  return STATUS_ORDER[row.queue ?? "excluded"] ?? 3;
}

export function rowsForSite(rows: OverviewRow[], site: OverviewSiteFilter) {
  if (site === "all") return rows;
  return rows.filter((row) => row.siteId === site);
}

export function overviewCounts(rows: OverviewRow[]) {
  const panels = rows.filter((row) => row.assetType === "panel");
  return {
    total: panels.length,
    normal: panels.filter((row) => row.kind === "normal").length,
    inspection: panels.filter((row) => row.queue === "inspection").length,
    review: panels.filter((row) => row.queue === "review").length,
    excluded: panels.filter((row) => row.queue === "excluded").length,
    circuits: rows.filter((row) => row.assetType === "circuit" && row.queue === "urgent").length,
  };
}

export function filterOverviewRows(
  rows: OverviewRow[],
  status: OverviewStatusFilter,
  query: string,
) {
  const needle = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (!matchesStatus(row, status)) return false;
    if (needle && !row.assetId.toLowerCase().includes(needle)) return false;
    return true;
  });
}

function matchesStatus(row: OverviewRow, status: OverviewStatusFilter) {
  if (status === "all") return row.assetType === "panel";
  if (status === "normal") return row.kind === "normal";
  if (status === "inspection") return row.assetType === "panel" && row.queue === "inspection";
  if (status === "review") return row.assetType === "panel" && row.queue === "review";
  if (status === "excluded") return row.assetType === "panel" && row.queue === "excluded";
  return row.queue === "urgent";
}
