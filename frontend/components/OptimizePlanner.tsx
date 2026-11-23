"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { DisplayModeBadge } from "@/components/DisplayModeBadge";
import { getSafetyScenarios, optimizeSafetyInspection } from "@/lib/api";
import type {
  SafetyGrade,
  SafetyOptimizeAsset,
  SafetyOptimizeResult,
  SafetyScenarioSummary,
} from "@/lib/types";

const presets = [90, 180];

function gradeClass(grade: SafetyGrade) {
  if (grade === "A") return "bg-amber text-white";
  if (grade === "B") return "bg-ink text-white";
  if (grade === "C") return "bg-card text-ink";
  return "border border-ink/15 bg-white text-muted";
}

function GradeBadge({ grade }: { grade: SafetyGrade }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${gradeClass(grade)}`}
    >
      {grade ?? "needs_review"}
    </span>
  );
}

function AssetCard({
  asset,
  extra,
}: {
  asset: SafetyOptimizeAsset;
  extra?: string;
}) {
  const candidates = asset.candidate_set ?? [];
  return (
    <li className="rounded-xl bg-card px-3 py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-medium text-ink">
          {asset.scenario_id}
          <span className="ml-2 font-normal text-muted">{asset.asset_id}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <GradeBadge grade={asset.safety_grade} />
          {asset.cp_status ? <DisplayModeBadge display={asset.cp_status} /> : null}
        </div>
      </div>
      <p className="mt-2 text-muted">
        {asset.task_type.replaceAll("_", " ")}
        {asset.assumed_inspection_minutes != null
          ? ` · assumed ${asset.assumed_inspection_minutes} min`
          : " · no inspection time assigned"}
        {asset.time_provenance === "assumed" ? " · assumed" : ""}
      </p>
      {candidates.length > 0 ? (
        <p className="mt-1 text-muted">Candidates: {candidates.join(", ")}</p>
      ) : null}
      <p className="mt-2 leading-6 text-ink">{asset.reason}</p>
      {extra ? <p className="mt-1 text-xs text-muted">{extra}</p> : null}
    </li>
  );
}

export function OptimizePlanner() {
  const [minutes, setMinutes] = useState(180);
  const [pending, setPending] = useState(false);
  const [loadingScenarios, setLoadingScenarios] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scenarios, setScenarios] = useState<SafetyScenarioSummary[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [result, setResult] = useState<SafetyOptimizeResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    getSafetyScenarios()
      .then((rows) => {
        if (cancelled) return;
        setScenarios(rows);
        setSelectedIds(rows.map((row) => row.scenario_id));
        setError(null);
      })
      .catch(() => {
        if (cancelled) return;
        setScenarios([]);
        setError("Could not load safety scenarios from the API.");
      })
      .finally(() => {
        if (!cancelled) setLoadingScenarios(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const allSelected = useMemo(
    () => scenarios.length > 0 && selectedIds.length === scenarios.length,
    [scenarios, selectedIds],
  );

  function toggleScenario(id: string) {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedIds.length === 0) {
      setResult(null);
      setError("Select at least one safety scenario.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      setResult(await optimizeSafetyInspection(minutes, selectedIds));
    } catch {
      setResult(null);
      setError("Could not reach the safety optimizer API.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="rounded-card border border-black/[0.06] bg-white p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-muted">
            Safety inspection window
          </p>
          <h2 className="mt-2 text-lg text-ink">Safety-first plan</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
            Demo of safety scenarios S1–S8. Separate from the panel-gallery
            literature energy simulation. Assumed inspection minutes allocate
            grade counts. Diagnostic review (CP top-2 / uncertain) is not in the
            time budget.
          </p>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2">
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setMinutes(preset)}
              className={`rounded-full px-3 py-1.5 text-sm ${
                minutes === preset
                  ? "bg-ink text-white"
                  : "border border-black/[0.08] text-ink"
              }`}
            >
              {preset} min
            </button>
          ))}
          <input
            type="number"
            min={0}
            value={minutes}
            onChange={(event) => setMinutes(Number(event.target.value))}
            className="w-24 rounded-full border border-black/[0.08] px-3 py-1.5 text-sm outline-none ring-amber/30 focus:ring-2"
          />
          <button
            type="submit"
            disabled={pending || loadingScenarios || selectedIds.length === 0}
            className="rounded-full bg-amber px-4 py-1.5 text-sm font-medium text-white disabled:opacity-70"
          >
            {pending ? "Planning…" : "Optimize"}
          </button>
        </form>
      </div>

      <div className="mt-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs uppercase tracking-[0.14em] text-muted">
            Safety scenarios
          </p>
          {scenarios.length > 0 ? (
            <button
              type="button"
              onClick={() =>
                setSelectedIds(allSelected ? [] : scenarios.map((row) => row.scenario_id))
              }
              className="text-xs text-muted underline-offset-4 hover:text-ink hover:underline"
            >
              {allSelected ? "Clear" : "Select all"}
            </button>
          ) : null}
        </div>
        {loadingScenarios ? (
          <p className="mt-3 text-sm text-muted">Loading scenarios…</p>
        ) : scenarios.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No safety scenarios available.</p>
        ) : (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {scenarios.map((scenario) => {
              const checked = selectedIds.includes(scenario.scenario_id);
              return (
                <li key={scenario.scenario_id}>
                  <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-black/[0.06] px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleScenario(scenario.scenario_id)}
                      className="mt-1"
                    />
                    <span>
                      <span className="font-medium text-ink">{scenario.scenario_id}</span>
                      <span className="ml-2 text-muted">{scenario.title}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {error ? <p className="mt-4 text-sm text-muted">{error}</p> : null}

      {result ? (
        <div className="mt-6 space-y-6">
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-muted">
              Time allocation
            </p>
            <p className="mt-2 text-sm leading-6 text-muted">
              Available {result.available_minutes} min · assigned{" "}
              {result.total_assumed_inspection_minutes} min (assumed) · remaining{" "}
              {result.remaining_minutes} min · selected A {result.selected_count_by_safety_grade.A} / B{" "}
              {result.selected_count_by_safety_grade.B} / C{" "}
              {result.selected_count_by_safety_grade.C}. Diagnostic review is not
              counted.
            </p>
          </div>

          <section>
            <h3 className="text-sm font-medium text-ink">1. Inspection plan</h3>
            {result.selected_assets.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No assets selected for inspection.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {result.selected_assets.map((asset) => (
                  <AssetCard
                    key={`plan-${asset.scenario_id}`}
                    asset={asset}
                    extra={
                      asset.in_urgent_review
                        ? "Also listed under urgent response. Selection does not clear the urgent state."
                        : undefined
                    }
                  />
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="text-sm font-medium text-ink">2. Urgent response</h3>
            {result.urgent_review.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No urgent-response assets.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {result.urgent_review.map((asset) => (
                  <AssetCard
                    key={`urgent-${asset.scenario_id}`}
                    asset={asset}
                    extra={
                      asset.in_inspection_plan
                        ? "Included in the inspection plan; urgent response is still separate."
                        : "Not included in the routine inspection plan."
                    }
                  />
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="text-sm font-medium text-ink">3. Diagnostic review</h3>
            <p className="mt-1 text-xs text-muted">
              Not included in the knapsack time budget. Do not count as inspection
              jobs.
            </p>
            {result.diagnostic_review.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No diagnostic-review assets.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {result.diagnostic_review.map((asset) => (
                  <AssetCard
                    key={`diag-${asset.scenario_id}`}
                    asset={asset}
                    extra={
                      asset.in_needs_review
                        ? "needs_review also stays. Do not treat as safe."
                        : "Safety grade is kept; only the defect type needs review."
                    }
                  />
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="text-sm font-medium text-ink">4. Excluded assets</h3>
            {result.excluded_assets.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No excluded assets.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {result.excluded_assets.map((asset) => (
                  <AssetCard
                    key={`ex-${asset.scenario_id}`}
                    asset={asset}
                    extra={[
                      asset.in_diagnostic_review ? "Routed to diagnostic review" : null,
                      asset.in_urgent_review ? "Also shown in urgent response" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : !error && !pending ? (
        <p className="mt-4 text-sm text-muted">
          Select scenarios and a time window, then run Optimize.
        </p>
      ) : null}
    </section>
  );
}
