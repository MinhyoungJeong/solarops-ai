import Link from "next/link";
import { notFound } from "next/navigation";
import { DisplayModeBadge } from "@/components/DisplayModeBadge";
import { ScreeningBadge } from "@/components/ScreeningBadge";
import { StatusBadge } from "@/components/StatusBadge";
import { ThermalPreview } from "@/components/ThermalPreview";
import { T } from "@/components/T";
import { getPanel } from "@/lib/api";
import { formatConfidence } from "@/lib/format";

export const dynamic = "force-dynamic";

type PanelPageProps = {
  params: { panelId: string };
};

export default async function PanelDetailPage({ params }: PanelPageProps) {
  const panel = await getPanel(params.panelId);

  if (!panel) {
    notFound();
  }

  const locationLine = [panel.location, panel.string_id]
    .filter(Boolean)
    .join(" · ");
  const showScreening =
    panel.display === "top2" ||
    panel.display === "uncertain" ||
    panel.reliability_tier === "screening_only";
  const candidateSet = panel.candidate_set ?? [];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link
            href="/dashboard"
            className="text-sm text-muted underline-offset-4 hover:text-ink hover:underline"
          >
            <T k="panel.back" />
          </Link>
          <h1 className="mt-3 font-mono text-4xl text-ink">{panel.id}</h1>
          {locationLine ? (
            <p className="mt-2 text-sm text-muted">{locationLine}</p>
          ) : null}
        </div>
        {showScreening ? <ScreeningBadge /> : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <ThermalPreview panel={panel} />
        <section className="space-y-4">
          <div className="rounded-card border border-black/[0.06] bg-white p-6">
            <p className="text-xs uppercase tracking-[0.16em] text-muted">
              <T k="panel.detection" />
            </p>
            <p className="mt-2 text-sm leading-6 text-ink">
              {panel.message ?? <T k="panel.fallback" />}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {panel.status ? <StatusBadge status={panel.status} /> : null}
              <DisplayModeBadge display={panel.display} />
            </div>
            <dl className="mt-6 grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-muted">
                  <T k="panel.top1" />
                </dt>
                <dd className="mt-1 text-ink">
                  {panel.top1 ?? panel.predicted_class ?? panel.fault_type ?? <T k="panel.none" />}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-muted">
                  <T k="panel.prob" />
                </dt>
                <dd className="mt-1 tabular-nums text-ink">
                  {formatConfidence(panel.top1_prob ?? panel.confidence)}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs uppercase tracking-[0.14em] text-muted">
                  <T k="panel.candidates" />
                </dt>
                <dd className="mt-1 text-ink">
                  {candidateSet.length > 0 ? candidateSet.join(", ") : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-muted">
                  <T k="panel.mode" />
                </dt>
                <dd className="mt-1 text-ink">{panel.display ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-muted">
                  <T k="panel.notice" />
                </dt>
                <dd className="mt-1 text-sm leading-6 text-ink">
                  {panel.message ?? "—"}
                </dd>
              </div>
            </dl>
          </div>
        </section>
      </div>
    </div>
  );
}
