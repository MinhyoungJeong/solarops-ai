import { priorityLabel } from "@/lib/format";
import type { Priority } from "@/lib/types";

const styles: Record<Priority, string> = {
  critical: "bg-amber text-white",
  medium: "bg-ink text-white",
  low: "bg-card text-muted",
};

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${styles[priority]}`}
    >
      {priorityLabel(priority)}
    </span>
  );
}
