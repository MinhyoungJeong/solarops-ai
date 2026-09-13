import Link from "next/link";
import { notFound } from "next/navigation";
import { PriorityBadge } from "@/components/PriorityBadge";
import { ScreeningBadge } from "@/components/ScreeningBadge";
import { StatusBadge } from "@/components/StatusBadge";
import { ThermalPreview } from "@/components/ThermalPreview";
import { getPanel } from "@/lib/api";
import { formatConfidence, formatKw, formatPercent } from "@/lib/format";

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
  const showScreening = panel.reliability_tier === "screening_only";

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link
            href="/dashboard"
            className="text-sm text-muted underline-offset-4 hover:text-ink hover:underline"
          >
            ← Dashboard
          </Link>
          <h1 className="mt-3 font-display text-4xl text-ink">{panel.id}</h1>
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
              Detection
            </p>
            <p className="mt-2 text-sm text-muted">
              CNN / AutoEncoder output from the stored thermal frame.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {panel.status ? <StatusBadge status={panel.status} /> : null}
              <PriorityBadge priority={panel.priority} />
            </div>
            <dl className="mt-6 grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-muted">
                  Predicted class
                </dt>
                <dd className="mt-1 text-ink">
                  {panel.predicted_class ?? panel.fault_type ?? "None"}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-muted">
                  Confidence
                </dt>
                <dd className="mt-1 text-ink">
                  {formatConfidence(panel.confidence)}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-muted">
                  Reconstruction error
                </dt>
                <dd className="mt-1 text-ink">
                  {panel.reconstruction_error != null
                    ? panel.reconstruction_error.toExponential(3)
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-muted">
                  AE anomaly flag
                </dt>
                <dd className="mt-1 text-ink">
                  {panel.is_anomaly_flagged ? "Flagged" : "Not flagged"}
                </dd>
              </div>
              {panel.status === "unknown_anomaly" ? (
                <div className="sm:col-span-2">
                  <dt className="text-xs uppercase tracking-[0.14em] text-muted">
                    Unknown-fault note
                  </dt>
                  <dd className="mt-1 text-sm leading-6 text-ink">
                    LCO-CNN assigns a known class because it never saw this
                    fault type. The AutoEncoder, trained only on No-Anomaly
                    frames, flags the reconstruction error instead.
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>

          <div className="rounded-card border border-black/[0.06] bg-white p-6">
            <p className="text-xs uppercase tracking-[0.16em] text-muted">
              Generation impact
            </p>
            <p className="mt-3 text-sm leading-6 text-muted">
              시뮬레이션 값 — 실제 결함 이미지 분석(AI 모델)과는 별개로, 결함
              유형별 예상 손실률 문헌치를 적용한 가정치입니다.
            </p>
            <dl className="mt-6 grid gap-4 sm:grid-cols-3">
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-muted">
                  Expected
                </dt>
                <dd className="mt-1 text-ink">{formatKw(panel.expected_kw)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-muted">
                  Simulated observed
                </dt>
                <dd className="mt-1 text-ink">
                  {formatKw(panel.simulated_observed_kw)}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-muted">
                  Estimated deviation
                </dt>
                <dd className="mt-1 text-ink">
                  {formatPercent(panel.estimated_deviation_pct)}
                </dd>
              </div>
              {panel.expected_recovery_kw != null ? (
                <div>
                  <dt className="text-xs uppercase tracking-[0.14em] text-muted">
                    Estimated recovery
                  </dt>
                  <dd className="mt-1 text-ink">
                    {formatKw(panel.expected_recovery_kw)}
                  </dd>
                </div>
              ) : null}
              {panel.repair_minutes != null ? (
                <div>
                  <dt className="text-xs uppercase tracking-[0.14em] text-muted">
                    Repair time
                  </dt>
                  <dd className="mt-1 text-ink">{panel.repair_minutes} min</dd>
                </div>
              ) : null}
            </dl>
          </div>
        </section>
      </div>
    </div>
  );
}
