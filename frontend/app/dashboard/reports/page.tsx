import { Suspense } from "react";
import { ReportList } from "@/components/ops/ReportList";

export const dynamic = "force-dynamic";

export default function ReportsPage() {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <Suspense fallback={null}>
        <ReportList />
      </Suspense>
    </div>
  );
}
