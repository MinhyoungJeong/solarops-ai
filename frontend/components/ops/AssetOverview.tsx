"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AssetDetail } from "@/components/ops/AssetDetail";
import {
  AnomalyTypeBadge,
  InspectionPriorityBadge,
  SafetyStatusBadge,
} from "@/components/ops/WorklistBadges";
import { WorkStatusMark } from "@/components/ops/WorkStatusControl";
import { getInspectionWorklist } from "@/lib/api";
import {
  OVERVIEW_PAGE_SIZE,
  OVERVIEW_SITES,
  filterOverviewRows,
  overviewCounts,
  overviewRows,
  rowsForSite,
  type OverviewRow,
  type OverviewSiteFilter,
  type OverviewSiteId,
  type OverviewStatusFilter,
} from "@/lib/asset-overview";
import { useI18n } from "@/lib/i18n";
import { DEMO_SITES, SITE_SCENARIOS } from "@/lib/site-layout";
import type { WorklistItem } from "@/lib/types";

const EMPTY: Record<OverviewSiteId, WorklistItem[]> = {
  "daejeon-a": [],
  "daejeon-b": [],
  "daejeon-c": [],
};

const SITE_FILTERS: OverviewSiteFilter[] = ["all", ...OVERVIEW_SITES];
const STATUS_FILTERS: OverviewStatusFilter[] = ["all", "normal", "inspection", "review", "urgent", "excluded"];

export function AssetOverview() {
  const { t } = useI18n();
  const [bySite, setBySite] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [site, setSite] = useState<OverviewSiteFilter>("all");
  const [status, setStatus] = useState<OverviewStatusFilter>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void Promise.all(
      OVERVIEW_SITES.map(async (siteId) => {
        const result = await getInspectionWorklist(SITE_SCENARIOS[siteId]);
        return [siteId, [...result.urgent, ...result.inspection, ...result.review, ...result.excluded]] as const;
      }),
    )
      .then((entries) => {
        if (!active) return;
        setBySite({ ...EMPTY, ...Object.fromEntries(entries) });
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError("dash.error.worklist");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const rows = useMemo(() => (error ? [] : overviewRows(bySite)), [bySite, error]);
  const siteRows = useMemo(() => rowsForSite(rows, site), [rows, site]);
  const counts = useMemo(() => overviewCounts(siteRows), [siteRows]);
  const visible = useMemo(() => filterOverviewRows(siteRows, status, query), [siteRows, status, query]);
  const pages = Math.max(1, Math.ceil(visible.length / OVERVIEW_PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const pageRows = visible.slice((currentPage - 1) * OVERVIEW_PAGE_SIZE, currentPage * OVERVIEW_PAGE_SIZE);
  const selected = rows.find((row) => row.key === selectedKey) ?? null;

  function chooseSite(next: OverviewSiteFilter) {
    setSite(next);
    setPage(1);
  }

  function chooseStatus(next: OverviewStatusFilter) {
    setStatus(next);
    setPage(1);
  }

  return (
    <div className="h-full min-h-0 overflow-y-auto">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-bold leading-tight text-ink">{t("assets.title")}</h1>
          <p className="mt-2 max-w-3xl text-[14px] leading-6 text-muted">{t("assets.notice")}</p>
        </div>
      </div>

      {error ? <p className="mt-4 text-[15px] text-red-800">{t(error)}</p> : null}
      {loading ? <p className="mt-4 text-[15px] text-muted">{t("assets.loading")}</p> : null}

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-6">
        <StatCard label={t("assets.total")} value={counts.total} onClick={() => chooseStatus("all")} pressed={status === "all"} />
        <StatCard label={t("assets.normal")} value={counts.normal} onClick={() => chooseStatus("normal")} pressed={status === "normal"} />
        <StatCard label={t("assets.inspection")} value={counts.inspection} onClick={() => chooseStatus("inspection")} pressed={status === "inspection"} />
        <StatCard label={t("assets.review")} value={counts.review} onClick={() => chooseStatus("review")} pressed={status === "review"} />
        <StatCard label={t("assets.excluded")} value={counts.excluded} onClick={() => chooseStatus("excluded")} pressed={status === "excluded"} />
        <StatCard label={t("assets.circuits")} value={counts.circuits} onClick={() => chooseStatus("urgent")} pressed={status === "urgent"} tone="alarm" />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {SITE_FILTERS.map((id) => (
          <FilterButton key={id} pressed={site === id} onClick={() => chooseSite(id)}>
            {id === "all" ? t("assets.sites.all") : siteName(id)}
          </FilterButton>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {STATUS_FILTERS.map((id) => (
          <FilterButton key={id} pressed={status === id} onClick={() => chooseStatus(id)}>
            {t(`assets.filter.${id}`)}
          </FilterButton>
        ))}
        <input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
          placeholder={t("assets.search")}
          aria-label={t("assets.search")}
          className="ml-auto w-full rounded-full border border-black/10 bg-white px-3 py-1.5 text-[14px] text-ink sm:w-64"
        />
      </div>

      {selected ? (
        <div className="mt-4">
          {selected.kind === "worklist" && selected.item ? (
            <div className="rounded-2xl bg-white p-4 shadow-sm shadow-black/[0.04]">
              <AssetDetail
                siteId={selected.siteId}
                asset={selected.item}
                onBack={() => setSelectedKey(null)}
                onConfirmed={() => setReloadKey((value) => value + 1)}
                onStatusSaved={() => setReloadKey((value) => value + 1)}
              />
            </div>
          ) : (
            <NormalDetail row={selected} onClose={() => setSelectedKey(null)} />
          )}
        </div>
      ) : null}

      <div className="mt-4 overflow-x-auto rounded-2xl bg-white p-4 shadow-sm shadow-black/[0.04]">
        <table className="w-full min-w-[720px] text-left text-[15px]">
          <thead className="text-[13px] text-muted">
            <tr>
              <th className="py-2 pr-3 font-medium">{t("assets.col.asset")}</th>
              <th className="py-2 pr-3 font-medium">{t("assets.col.site")}</th>
              <th className="py-2 pr-3 font-medium">{t("assets.col.type")}</th>
              <th className="py-2 pr-3 font-medium">{t("assets.col.anomaly")}</th>
              <th className="py-2 pr-3 font-medium">{t("assets.col.safety")}</th>
              <th className="py-2 pr-3 font-medium">{t("assets.col.priority")}</th>
              <th className="py-2 font-medium">{t("assets.col.status")}</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row) => (
              <tr
                key={row.key}
                onClick={() => setSelectedKey(row.key)}
                className={`cursor-pointer border-t border-black/[0.05] ${selectedKey === row.key ? "bg-black/[0.03]" : "hover:bg-black/[0.02]"}`}
              >
                <td className="py-2 pr-3 font-mono text-[14px] font-medium text-ink">{row.assetId}</td>
                <td className="py-2 pr-3">{siteName(row.siteId)}</td>
                <td className="py-2 pr-3">{row.assetType === "circuit" ? t("plan.circuit") : t("plan.panel")}</td>
                <td className="py-2 pr-3">{row.kind === "normal" ? <QuietLabel>{t("assets.noAnomaly")}</QuietLabel> : <AnomalyTypeBadge predictedClass={row.item?.predicted_class ?? null} />}</td>
                <td className="py-2 pr-3">{row.kind === "normal" ? <QuietLabel>{t("assets.na")}</QuietLabel> : <SafetyStatusBadge grade={row.item?.safety_grade ?? null} />}</td>
                <td className="py-2 pr-3">{row.kind === "normal" ? <QuietLabel>{t("priority.NA")}</QuietLabel> : <InspectionPriorityBadge priority={row.item?.inspection_priority ?? null} />}</td>
                <td className="py-2">
                  {row.kind === "normal" || !row.item ? (
                    <NormalLabel>{t("assets.normal")}</NormalLabel>
                  ) : (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <WorkStatusMark status={row.item.work_status} />
                      {row.item.work_status === "done" ? (
                        <Link
                          href={`/dashboard/reports?scenario=${encodeURIComponent(row.item.scenario_id)}`}
                          onClick={(event) => event.stopPropagation()}
                          className="text-[13px] font-medium text-ink underline underline-offset-2"
                        >
                          {t("assets.viewReport")}
                        </Link>
                      ) : null}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && pageRows.length === 0 ? <p className="py-6 text-[14px] text-muted">{t("assets.empty")}</p> : null}
        <div className="mt-3 flex items-center justify-end gap-2 text-[14px]">
          <span className="mr-auto tabular-nums text-muted">{t("assets.page", { page: currentPage, pages, count: visible.length })}</span>
          <button type="button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} className="rounded-full bg-white px-3 py-1.5 font-medium text-ink ring-1 ring-black/10 disabled:opacity-40">
            {t("assets.prev")}
          </button>
          <button type="button" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)} className="rounded-full bg-ink px-3 py-1.5 font-medium text-white disabled:opacity-40">
            {t("assets.next")}
          </button>
        </div>
      </div>
    </div>
  );
}

function siteName(siteId: OverviewSiteId) {
  return DEMO_SITES.find((site) => site.id === siteId)?.name ?? siteId;
}

function FilterButton({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={pressed} className={`rounded-full px-3 py-1.5 text-[14px] ${pressed ? "bg-ink text-white" : "bg-slate-100 text-ink"}`}>
      {children}
    </button>
  );
}

function StatCard({
  label,
  value,
  onClick,
  pressed,
  tone = "plain",
}: {
  label: string;
  value: number;
  onClick: () => void;
  pressed: boolean;
  tone?: "plain" | "alarm";
}) {
  return (
    <button type="button" onClick={onClick} aria-pressed={pressed} className={`rounded-2xl bg-white px-3 py-3 text-left shadow-sm shadow-black/[0.04] ${pressed ? "ring-1 ring-ink" : ""}`}>
      <span className="block text-[13px] text-muted">{label}</span>
      <span className={`mt-1 block text-[28px] font-bold leading-none tabular-nums ${tone === "alarm" ? "text-red-800" : "text-ink"}`}>{value}</span>
    </button>
  );
}

function QuietLabel({ children }: { children: string }) {
  return <span className="inline-flex rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-slate-600">{children}</span>;
}

function NormalLabel({ children }: { children: string }) {
  return <span className="inline-flex rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-emerald-800">{children}</span>;
}

function NormalDetail({ row, onClose }: { row: OverviewRow; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm shadow-black/[0.04]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[13px] text-muted">{t("assets.normal")}</p>
          <h2 className="mt-1 font-mono text-[22px] font-semibold text-ink">{row.assetId}</h2>
        </div>
        <button type="button" onClick={onClose} className="rounded-full bg-ink px-3 py-1.5 text-[14px] font-medium text-white">{t("assets.close")}</button>
      </div>
      <dl className="mt-4 grid gap-3 text-[15px] sm:grid-cols-2">
        <div>
          <dt className="text-[13px] text-muted">{t("assets.col.site")}</dt>
          <dd>{siteName(row.siteId)}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">{t("assets.col.type")}</dt>
          <dd>{t("plan.panel")}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">{t("assets.col.anomaly")}</dt>
          <dd>{t("assets.noAnomaly")}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">{t("assets.col.safety")}</dt>
          <dd>{t("assets.na")}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">{t("assets.col.priority")}</dt>
          <dd>{t("priority.NA")}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">{t("assets.col.status")}</dt>
          <dd><NormalLabel>{t("assets.normal")}</NormalLabel></dd>
        </div>
      </dl>
      <p className="mt-4 text-[13px] leading-5 text-muted">{t("assets.normalDetail")}</p>
    </section>
  );
}
