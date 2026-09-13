type SimulatedBadgeProps = {
  className?: string;
};

export function SimulatedBadge({ className = "" }: SimulatedBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full border border-amber/30 bg-amber/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-ink ${className}`}
    >
      Simulated Operational Scenario
    </span>
  );
}
