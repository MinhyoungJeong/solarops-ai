"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { optimizeMaintenance } from "@/lib/api";
import { formatKw } from "@/lib/format";
import type { OptimizeResult } from "@/lib/types";

const presets = [90, 180];

export function OptimizePlanner() {
  const [minutes, setMinutes] = useState(180);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OptimizeResult | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);

    try {
      setResult(await optimizeMaintenance(minutes));
    } catch {
      setResult(null);
      setError("Could not reach the optimizer API.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="rounded-card border border-black/[0.06] bg-white p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-muted">
            Maintenance window
          </p>
          <h2 className="mt-2 text-lg text-ink">Time-constrained plan</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
            시뮬레이션 값 — 실제 결함 이미지 분석(AI 모델)과는 별개로, 결함
            유형별 예상 손실률 문헌치를 적용한 가정치입니다.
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
            disabled={pending}
            className="rounded-full bg-amber px-4 py-1.5 text-sm font-medium text-white disabled:opacity-70"
          >
            {pending ? "Planning…" : "Optimize"}
          </button>
        </form>
      </div>

      {error ? <p className="mt-4 text-sm text-muted">{error}</p> : null}

      {result ? (
        <div className="mt-5 space-y-3">
          <p className="text-sm text-muted">
            Estimated recovery {formatKw(result.total_recovery_kw)} in the
            selected window.
          </p>
          <ul className="space-y-2">
            {result.selected_panels.map((panel) => (
              <li
                key={panel.id}
                className="flex items-center justify-between rounded-xl bg-card px-3 py-2 text-sm"
              >
                <Link
                  href={`/dashboard/${panel.id}`}
                  className="font-medium text-ink underline-offset-4 hover:underline"
                >
                  {panel.id}
                </Link>
                <span className="text-muted">
                  {formatKw(panel.expected_recovery_kw)} · {panel.repair_minutes}{" "}
                  min
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
