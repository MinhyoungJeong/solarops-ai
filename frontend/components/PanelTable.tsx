import Link from "next/link";
import { T } from "@/components/T";
import { formatConfidence } from "@/lib/format";
import type { Panel } from "@/lib/types";
import { DisplayModeBadge } from "./DisplayModeBadge";
import { StatusBadge } from "./StatusBadge";

export function PanelTable({ panels }: { panels: Panel[] }) {
  return (
    <div className="overflow-hidden rounded-card border border-black/[0.06] bg-white">
      <table className="min-w-full text-left text-sm">
        <thead className="border-b border-black/[0.06] text-xs uppercase tracking-[0.14em] text-muted">
          <tr>
            <th className="px-5 py-4 font-semibold"><T k="table.panel" /></th>
            <th className="px-5 py-4 font-semibold"><T k="table.status" /></th>
            <th className="hidden px-5 py-4 font-semibold md:table-cell">
              <T k="table.top1" />
            </th>
            <th className="hidden px-5 py-4 font-semibold lg:table-cell">
              <T k="table.mode" />
            </th>
            <th className="hidden px-5 py-4 font-semibold sm:table-cell">
              <T k="table.confidence" />
            </th>
            <th className="px-5 py-4 font-semibold" />
          </tr>
        </thead>
        <tbody>
          {panels.map((panel) => (
            <tr
              key={panel.id}
              className="border-b border-black/[0.04] last:border-0"
            >
              <td className="px-5 py-4 font-mono font-medium text-ink">{panel.id}</td>
              <td className="px-5 py-4">
                <StatusBadge status={panel.status} />
              </td>
              <td className="hidden px-5 py-4 text-muted md:table-cell">
                {panel.fault_type ?? "—"}
              </td>
              <td className="hidden px-5 py-4 lg:table-cell">
                <DisplayModeBadge display={panel.display} />
              </td>
              <td className="hidden px-5 py-4 tabular-nums text-ink sm:table-cell">
                {formatConfidence(panel.confidence)}
              </td>
              <td className="px-5 py-4 text-right">
                <Link
                  href={`/dashboard/${panel.id}`}
                  className="text-sm font-medium text-ink underline-offset-4 hover:underline"
                >
                  View
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
