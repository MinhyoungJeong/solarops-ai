import { statusLabel } from "@/lib/format";
import type { PanelStatus } from "@/lib/types";

const styles: Record<PanelStatus, string> = {
  normal: "bg-card text-ink",
  known_anomaly: "bg-ink text-white",
  unknown_anomaly: "border border-ink/15 bg-white text-ink",
};

export function StatusBadge({ status }: { status: PanelStatus }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${styles[status]}`}
    >
      {statusLabel(status)}
    </span>
  );
}
