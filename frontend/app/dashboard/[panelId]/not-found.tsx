import Link from "next/link";

export default function PanelNotFound() {
  return (
    <div className="rounded-card border border-black/[0.06] bg-white px-6 py-16 text-center">
      <p className="text-xs uppercase tracking-[0.18em] text-muted">
        Panel not found
      </p>
      <h1 className="mt-3 font-display text-4xl font-bold text-ink">No mock record</h1>
      <Link
        href="/dashboard"
        className="mt-6 inline-flex text-sm font-medium text-ink underline-offset-4 hover:underline"
      >
        Back to dashboard
      </Link>
    </div>
  );
}
