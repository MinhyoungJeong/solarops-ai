const STAGES = [
  "Inspection Started",
  "Safety Check",
  "Panel Inspection",
  "Recording Findings",
  "Final Review",
  "Session Completed",
];

function stageState(index: number, current: number) {
  if (index < current) return "done";
  if (index === current) return "active";
  return "pending";
}

function Bar({ state }: { state: "done" | "active" | "pending" }) {
  const tone =
    state === "done" ? "bg-emerald-600" : state === "active" ? "bg-ink inspection-bar-pulse" : "bg-slate-200";
  return <span className={`block h-10 w-2.5 shrink-0 rounded-full ${tone}`} />;
}

export function ProgressTracker({
  stage,
  assetId,
  task,
  position,
  panelCompletion,
  urgentRecorded,
  reviewTotal,
}: {
  stage: number;
  assetId: string;
  task: string;
  position: string | null;
  panelCompletion: string;
  urgentRecorded: string;
  reviewTotal: string;
}) {
  return (
    <>
      <aside className="hidden w-64 shrink-0 flex-col rounded-lg border border-black/[0.06] bg-white p-4 lg:flex">
        <p className="text-[11px] uppercase tracking-wide text-muted">Now</p>
        <p className="mt-1 font-mono text-base font-medium text-ink" data-progress-asset={assetId || ""}>
          {assetId || "—"}
        </p>
        <p className="mt-1 text-sm leading-5 text-ink">{task}</p>
        {position ? <p className="mt-1 text-xs text-muted">{position}</p> : null}
        <ol className="mt-4 space-y-3">
          {STAGES.map((label, index) => {
            const state = stageState(index, stage);
            return (
              <li key={label} className="flex items-center gap-3">
                <Bar state={state} />
                <span className={`text-sm leading-5 ${state === "pending" ? "text-slate-400" : "text-ink"}`}>
                  {state === "done" ? "✓ " : ""}
                  {label}
                </span>
              </li>
            );
          })}
        </ol>
        <div className="mt-4 space-y-1 border-t border-black/[0.06] pt-3 text-xs leading-5 text-muted">
          <p>{panelCompletion}</p>
          <p>{urgentRecorded}</p>
          <p>{reviewTotal}</p>
        </div>
      </aside>
      <div className="rounded-lg border border-black/[0.06] bg-white px-3 py-2 lg:hidden">
        <p className="font-mono text-sm font-medium text-ink">{assetId || "—"}</p>
        <p className="text-sm text-ink">{task}</p>
        {position ? <p className="text-xs text-muted">{position}</p> : null}
        <div className="mt-2 flex gap-1.5" aria-hidden>
          {STAGES.map((label, index) => {
            const state = stageState(index, stage);
            return (
              <span
                key={label}
                className={`h-2 flex-1 rounded-full ${
                  state === "done" ? "bg-emerald-600" : state === "active" ? "bg-ink inspection-bar-pulse" : "bg-slate-200"
                }`}
              />
            );
          })}
        </div>
      </div>
    </>
  );
}
