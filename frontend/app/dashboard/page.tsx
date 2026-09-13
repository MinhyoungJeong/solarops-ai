import { OptimizePlanner } from "@/components/OptimizePlanner";
import { PanelTable } from "@/components/PanelTable";
import { StatCard } from "@/components/StatCard";
import { getPanels } from "@/lib/api";
import type { Panel } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  let panels: Panel[] = [];
  let loadError = false;

  try {
    panels = await getPanels();
  } catch {
    loadError = true;
  }

  const stats = {
    total: panels.length,
    normal: panels.filter((panel) => panel.status === "normal").length,
    knownAnomaly: panels.filter((panel) => panel.status === "known_anomaly")
      .length,
    unknownAnomaly: panels.filter(
      (panel) => panel.status === "unknown_anomaly",
    ).length,
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-muted">
            Fleet overview
          </p>
          <h1 className="mt-2 font-display text-4xl text-ink">Dashboard</h1>
        </div>
        <p className="max-w-sm text-right text-sm leading-6 text-muted">
          탐지 결과는 학습된 모델 출력입니다. 발전량·정비시간은 문헌 기반
          시뮬레이션입니다.
        </p>
      </div>

      {loadError ? (
        <p className="rounded-card border border-black/[0.06] bg-white px-5 py-6 text-sm text-muted">
          Could not reach the local API. Confirm the FastAPI server is running
          on {process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000"}.
        </p>
      ) : (
        <>
          <section className="grid gap-4 md:grid-cols-3">
            <StatCard
              label="Normal"
              value={stats.normal}
              hint="Within expected band"
            />
            <StatCard
              label="Known Anomaly"
              value={stats.knownAnomaly}
              hint="Classified by the trained CNN"
            />
            <StatCard
              label="Unknown Anomaly"
              value={stats.unknownAnomaly}
              hint="AutoEncoder residual only"
            />
          </section>

          <OptimizePlanner />

          <section className="space-y-4">
            <div>
              <h2 className="text-lg text-ink">Panel list</h2>
              <p className="mt-1 text-sm text-muted">
                {stats.total} strings from GET /api/panels.
              </p>
            </div>
            <PanelTable panels={panels} />
          </section>
        </>
      )}
    </div>
  );
}
