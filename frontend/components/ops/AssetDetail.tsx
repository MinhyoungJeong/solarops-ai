"use client";

import { useState } from "react";
import { ThermalPreview } from "@/components/ThermalPreview";
import { formatConfidence } from "@/lib/format";
import { cpLabel, gradeLabel, planStatus, shortReason, taskLabel } from "@/lib/ops-labels";
import {
  DEMO_THERMAL_LINKS,
  displayAssetId,
  layoutBindForScenario,
  layoutId,
  type SiteId,
} from "@/lib/site-layout";
import type { PanelDetail, SafetyOptimizeAsset } from "@/lib/types";

function GradeChip({ asset }: { asset: SafetyOptimizeAsset }) {
  const tone =
    asset.safety_grade === "A"
      ? "bg-red-600 text-white"
      : asset.safety_grade === "B"
        ? "bg-amber text-white"
        : asset.safety_grade === "C"
          ? "bg-yellow-300 text-ink"
          : "border border-ink/20 bg-white text-muted";
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${tone}`}>
      {asset.safety_grade ?? "—"} · {gradeLabel(asset.safety_grade)}
    </span>
  );
}

export function AssetDetail({
  siteId,
  asset,
  panel,
  panelError,
}: {
  siteId: SiteId;
  asset: SafetyOptimizeAsset | null;
  panel: PanelDetail | null;
  panelError: boolean;
}) {
  const [openImage, setOpenImage] = useState(false);

  if (!asset) {
    return (
      <div className="flex h-full items-center justify-center rounded-xl border border-black/[0.06] bg-white px-3 text-sm text-muted">
        점검할 패널을 선택하세요
      </div>
    );
  }

  const place = layoutBindForScenario(siteId, asset.scenario_id);
  const thermalLink = DEMO_THERMAL_LINKS[asset.scenario_id];
  const minutes = asset.assumed_inspection_minutes;
  const isCircuit = asset.asset_type !== "panel";
  const thermalClear = asset.predicted_class === "No-Anomaly";
  const electricalIssue = asset.task_type === "electrical_inspection";
  const prediction = thermalClear
    ? "열화상 이상 없음"
    : asset.predicted_class
      ? asset.predicted_class
      : "예측 없음";

  return (
    <div className="flex h-full min-h-0 flex-col overflow-auto rounded-xl border border-black/[0.06] bg-white px-3 py-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] text-muted">
            {isCircuit ? "회로" : "패널"} · {asset.scenario_id} · {planStatus(asset)}
          </p>
          <h2 className="truncate text-base text-ink">{displayAssetId(asset.asset_id)}</h2>
          <p className="text-[11px] text-muted">
            {place
              ? `${layoutId(place.array, place.row, place.col)} · 시뮬레이션 위치`
              : "위치 미확인 긴급 대응"}
          </p>
        </div>
        <GradeChip asset={asset} />
      </div>

      {thermalLink ? (
        <div className="mt-2">
          {panel ? (
            <ThermalPreview panel={panel} compact className="max-h-28" onOpen={() => setOpenImage(true)} />
          ) : (
            <p className="text-xs text-muted">
              {panelError ? "열화상 이미지를 불러오지 못했습니다." : "열화상 로딩 중…"}
            </p>
          )}
        </div>
      ) : (
        <p className="mt-2 rounded-lg bg-black/[0.04] px-2.5 py-2 text-xs text-ink">
          {isCircuit ? `${shortReason(asset)} · 열화상 없음` : "연결된 열화상 없음"}
        </p>
      )}

      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
        <div>
          <dt className="text-[11px] text-muted">열화상</dt>
          <dd className="text-ink">{prediction}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">전기</dt>
          <dd className="text-ink">{electricalIssue ? "이상 확인" : "해당 없음"}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">CP</dt>
          <dd className="text-ink">{cpLabel(asset.cp_status)}</dd>
        </div>
        {panel?.top1_prob != null ? (
          <div>
            <dt className="text-[11px] text-muted">모델 확률</dt>
            <dd className="text-ink">{formatConfidence(panel.top1_prob)}</dd>
          </div>
        ) : (
          <div>
            <dt className="text-[11px] text-muted">권장 조치</dt>
            <dd className="text-ink">{taskLabel(asset.task_type)}</dd>
          </div>
        )}
        {(asset.cp_status === "top2" || asset.cp_status === "uncertain") &&
        asset.candidate_set.length > 0 ? (
          <div className="col-span-2">
            <dt className="text-[11px] text-muted">결함 후보</dt>
            <dd className="text-ink">{asset.candidate_set.join(" / ")}</dd>
          </div>
        ) : null}
        {panel?.top1_prob != null ? (
          <div>
            <dt className="text-[11px] text-muted">권장 조치</dt>
            <dd className="text-ink">{taskLabel(asset.task_type)}</dd>
          </div>
        ) : null}
        <div>
          <dt className="text-[11px] text-muted">가정 시간</dt>
          <dd className="text-ink">{minutes == null ? "시간 미배정" : `약 ${minutes}분 (가정)`}</dd>
        </div>
      </dl>

      {openImage && panel ? (
        <button
          type="button"
          className="fixed inset-0 z-50 grid place-items-center bg-ink/70 p-6"
          onClick={() => setOpenImage(false)}
        >
          <ThermalPreview panel={panel} className="max-h-[80vh] max-w-3xl" />
        </button>
      ) : null}
    </div>
  );
}
