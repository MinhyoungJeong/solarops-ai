import { OpsDashboard } from "@/components/ops/OpsDashboard";

export const dynamic = "force-dynamic";

export default function DashboardPage() {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <OpsDashboard />
    </div>
  );
}
