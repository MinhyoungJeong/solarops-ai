"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { getInspectionWorklist, listReports, type StoredReport } from "@/lib/api";
import { formatConfidence } from "@/lib/format";
import { formatStamp, useI18n } from "@/lib/i18n";
import type { CopyFn } from "@/lib/i18n-dict";
import { DEMO_SITES, SITE_SCENARIOS, displayAssetId, type SiteId } from "@/lib/site-layout";
import type { WorklistItem } from "@/lib/types";

const SITES: SiteId[] = ["daejeon-a", "daejeon-b", "daejeon-c", "priority-demo"];

function demoText(value: string, t: CopyFn) {
  if (value === "가상 현장 기록") return t("track.demo.findings");
  if (value === "가상 조치") return t("track.demo.action");
  return value;
}

export function ReportList() {
  const { t, lang } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const scenario = params.get("scenario");
  const [reports, setReports] = useState<StoredReport[]>([]);
  const [assets, setAssets] = useState<Record<string, WorklistItem>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void Promise.all([
      listReports(),
      Promise.all(SITES.map((siteId) => getInspectionWorklist(SITE_SCENARIOS[siteId]))),
    ])
      .then(([payload, worklists]) => {
        if (!active) return;
        const byScenario: Record<string, WorklistItem> = {};
        for (const worklist of worklists) {
          for (const item of [...worklist.urgent, ...worklist.inspection, ...worklist.review, ...worklist.excluded]) {
            byScenario[item.scenario_id] = item;
          }
        }
        setReports(payload.reports);
        setAssets(byScenario);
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
  }, []);

  const selected = useMemo(() => {
    if (openId) return reports.find((item) => item.report_id === openId) ?? null;
    if (!scenario) return null;
    return reports.find((item) => item.scenario_id === scenario) ?? null;
  }, [openId, reports, scenario]);

  return (
    <div className="h-full min-h-0 overflow-y-auto">
      <h1 className="text-[28px] font-bold leading-tight text-ink">{t("reports.title")}</h1>
      <p className="mt-2 max-w-3xl text-[14px] leading-6 text-muted">{t("reports.notice")}</p>
      {error ? <p className="mt-4 text-[15px] text-red-800">{t(error)}</p> : null}
      {loading ? <p className="mt-4 text-[15px] text-muted">{t("assets.loading")}</p> : null}

      {selected ? (
        <ReportDetail
          report={selected}
          asset={assets[selected.scenario_id] ?? null}
          onBack={() => {
            setOpenId(null);
            if (scenario) router.replace("/dashboard/reports");
          }}
        />
      ) : null}

      <div className="mt-4 overflow-x-auto rounded-2xl bg-white p-4 shadow-sm shadow-black/[0.04]">
        <table className="w-full min-w-[720px] text-left text-[15px]">
          <thead className="text-[13px] text-muted">
            <tr>
              <th className="py-2 pr-3 font-medium">{t("reports.col.asset")}</th>
              <th className="py-2 pr-3 font-medium">{t("reports.col.site")}</th>
              <th className="py-2 pr-3 font-medium">{t("reports.col.completed")}</th>
              <th className="py-2 pr-3 font-medium">{t("reports.col.assignee")}</th>
              <th className="py-2 pr-3 font-medium">{t("reports.col.action")}</th>
              <th className="py-2 font-medium">{t("reports.col.follow")}</th>
            </tr>
          </thead>
          <tbody>
            {reports.map((report) => {
              const asset = assets[report.scenario_id];
              const name = asset ? displayAssetId(asset.asset_id) : report.scenario_id;
              const siteName = DEMO_SITES.find((site) => site.id === report.site_id)?.name ?? report.site_id;
              return (
                <tr
                  key={report.report_id}
                  onClick={() => setOpenId(report.report_id)}
                  className="cursor-pointer border-t border-black/[0.05] hover:bg-black/[0.02]"
                >
                  <td className="py-2 pr-3 font-mono text-[14px] font-medium text-ink">{name}</td>
                  <td className="py-2 pr-3">{siteName}</td>
                  <td className="py-2 pr-3 tabular-nums">{report.completed_at ? formatStamp(report.completed_at, lang, "datetime") : "—"}</td>
                  <td className="py-2 pr-3">{report.plan_assignee || "—"}</td>
                  <td className="py-2 pr-3">{demoText(report.action_taken, t) || "—"}</td>
                  <td className="py-2">{report.field_follow_up ? t("reports.followYes") : t("reports.followNo")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!loading && reports.length === 0 ? <p className="py-6 text-[14px] text-muted">{t("reports.empty")}</p> : null}
      </div>
    </div>
  );
}

function ReportDetail({
  report,
  asset,
  onBack,
}: {
  report: StoredReport;
  asset: WorklistItem | null;
  onBack: () => void;
}) {
  const { t, lang } = useI18n();
  const name = asset ? displayAssetId(asset.asset_id) : report.scenario_id;
  const siteName = DEMO_SITES.find((site) => site.id === report.site_id)?.name ?? report.site_id;
  const circuit = asset?.asset_type === "circuit";
  const ai = asset?.predicted_class ? `${asset.predicted_class} · ${formatConfidence(asset.top1_prob ?? null)}` : "—";
  const work = [demoText(report.findings_note, t), demoText(report.action_taken, t)].filter(Boolean).join("\n");
  return (
    <section className="mt-4 rounded-2xl bg-white p-5 shadow-sm shadow-black/[0.04]" data-report-id={report.report_id}>
      <button type="button" onClick={onBack} className="text-[14px] font-medium text-ink underline underline-offset-2">
        {t("reports.back")}
      </button>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <h2 className="font-mono text-[22px] font-semibold text-ink">{name}</h2>
        <span className="text-[14px] font-medium text-emerald-700">{t("track.status.completed")}</span>
      </div>
      <dl className="mt-4 space-y-3 text-[15px]">
        <div>
          <dt className="text-[13px] text-muted">{t("track.results.site")}</dt>
          <dd>{siteName}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">{t("track.results.assignee")}</dt>
          <dd>{report.plan_assignee || "—"}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">{t("track.results.completed")}</dt>
          <dd className="tabular-nums">{report.completed_at ? formatStamp(report.completed_at, lang, "datetime") : "—"}</dd>
        </div>
        {circuit ? null : (
          <div>
            <dt className="text-[13px] text-muted">{t("track.results.ai")}</dt>
            <dd className="tabular-nums">{ai}</dd>
          </div>
        )}
        <div>
          <dt className="text-[13px] text-muted">{t("track.results.work")}</dt>
          <dd className="mt-1 whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 leading-6">{work || "—"}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">{t("track.results.follow")}</dt>
          <dd className={report.field_follow_up ? "font-medium text-orange-700" : ""}>
            {report.field_follow_up ? t("track.results.followYes") : t("track.results.followNo")}
          </dd>
        </div>
      </dl>
      <p className="mt-4 text-[12px] leading-5 text-muted">{t("track.disclaimer")}</p>
      <p className="mt-2 text-[12px] text-muted">{t("reports.simulated")}</p>
    </section>
  );
}
