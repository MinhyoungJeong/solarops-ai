"use client";

import { Suspense } from "react";
import { PlanMode } from "@/components/ops/inspection/PlanMode";

export default function PlanPage() {
  return (
    <Suspense fallback={null}>
      <PlanMode />
    </Suspense>
  );
}
