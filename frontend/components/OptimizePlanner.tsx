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
          ? ` · 가정 ${asset.assumed_inspection_minutes}분`
          : " · 점검 시간 미배정"}
        {asset.time_provenance === "assumed" ? " · assumed" : ""}
      </p>
      {candidates.length > 0 ? (
        <p className="mt-1 text-muted">후보: {candidates.join(", ")}</p>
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
            안전 시나리오 S1–S8 데모입니다. 패널 갤러리의 문헌 기반 발전량
            시뮬레이션과 별개이며, 가정 점검 시간으로 등급별 점검 건수를
            배분합니다. 진단 확인(CP top2/uncertain)은 시간 예산에 넣지 않습니다.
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
              가능 {result.available_minutes}분 · 계획 배정{" "}
              {result.total_assumed_inspection_minutes}분(가정) · 잔여{" "}
              {result.remaining_minutes}분 · 선정 A {result.selected_count_by_safety_grade.A} / B{" "}
              {result.selected_count_by_safety_grade.B} / C{" "}
              {result.selected_count_by_safety_grade.C}건. 진단 확인은 합산하지
              않습니다.
            </p>
          </div>

          <section>
            <h3 className="text-sm font-medium text-ink">① 점검 계획</h3>
            {result.selected_assets.length === 0 ? (
              <p className="mt-2 text-sm text-muted">선정된 점검 대상이 없습니다.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {result.selected_assets.map((asset) => (
                  <AssetCard
                    key={`plan-${asset.scenario_id}`}
                    asset={asset}
                    extra={
                      asset.in_urgent_review
                        ? "긴급 대응 목록에도 포함됩니다. 선정되어도 긴급 상태가 해소되지 않습니다."
                        : undefined
                    }
                  />
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="text-sm font-medium text-ink">② 긴급 대응</h3>
            {result.urgent_review.length === 0 ? (
              <p className="mt-2 text-sm text-muted">긴급 대응 대상이 없습니다.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {result.urgent_review.map((asset) => (
                  <AssetCard
                    key={`urgent-${asset.scenario_id}`}
                    asset={asset}
                    extra={
                      asset.in_inspection_plan
                        ? "점검 계획에 포함되어 있으나 긴급 대응은 별도입니다."
                        : "일반 점검 계획에는 포함되지 않았습니다."
                    }
                  />
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="text-sm font-medium text-ink">③ 추가 진단 확인</h3>
            <p className="mt-1 text-xs text-muted">
              일반 Knapsack 시간 예산에 포함하지 않습니다. 점검 건수로 합산하지
              마세요.
            </p>
            {result.diagnostic_review.length === 0 ? (
              <p className="mt-2 text-sm text-muted">추가 진단 확인 대상이 없습니다.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {result.diagnostic_review.map((asset) => (
                  <AssetCard
                    key={`diag-${asset.scenario_id}`}
                    asset={asset}
                    extra={
                      asset.in_needs_review
                        ? "needs_review 상태도 유지됩니다. 안전하다고 보지 않습니다."
                        : "안전 등급은 유지되며, 결함 유형만 추가 확인합니다."
                    }
                  />
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="text-sm font-medium text-ink">④ 제외 자산</h3>
            {result.excluded_assets.length === 0 ? (
              <p className="mt-2 text-sm text-muted">제외된 자산이 없습니다.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {result.excluded_assets.map((asset) => (
                  <AssetCard
                    key={`ex-${asset.scenario_id}`}
                    asset={asset}
                    extra={[
                      asset.in_diagnostic_review ? "진단 확인 목록으로 분류됨" : null,
                      asset.in_urgent_review ? "긴급 대응 목록에도 표시됨" : null,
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
          시나리오와 시간을 선택한 뒤 Optimize를 실행하세요.
        </p>
      ) : null}
    </section>
  );
}
