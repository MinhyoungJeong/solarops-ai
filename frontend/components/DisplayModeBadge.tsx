type DisplayMode = "single" | "top2" | "uncertain" | string;

const styles: Record<string, string> = {
  single: "bg-ink text-white",
  top2: "border border-amber/40 bg-amber/10 text-ink",
  uncertain: "border border-ink/15 bg-white text-ink",
};

export function DisplayModeBadge({ display }: { display?: DisplayMode }) {
  if (!display) return null;
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
        styles[display] ?? "border border-ink/15 bg-white text-ink"
      }`}
    >
      {display}
    </span>
  );
}
