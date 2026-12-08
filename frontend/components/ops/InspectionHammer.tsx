export function InspectionHammer({ paused }: { paused: boolean }) {
  return (
    <div
      className={`grid h-9 w-9 place-items-center rounded-2xl bg-ink/90 text-white shadow-lg ring-2 ring-white ${paused ? "inspection-motion-paused" : ""}`}
      data-inspection-hammer="true"
    >
      <svg viewBox="0 0 24 24" className="inspection-hammer h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <path d="M4 19l6-6" />
        <path d="M9 14l7-7 3 3-7 7-3-3z" />
        <path d="M14 5l4 4" />
      </svg>
    </div>
  );
}
