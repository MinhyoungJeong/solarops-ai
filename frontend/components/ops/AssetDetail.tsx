"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ThermalPreview } from "@/components/ThermalPreview";
import {
  AnomalyTypeBadge,
  InspectionPriorityBadge,
  SafetyStatusBadge,
} from "@/components/ops/WorklistBadges";
import { WorkStatusControl } from "@/components/ops/WorkStatusControl";
import { resetFieldConfirmation, saveFieldConfirmation } from "@/lib/api";
import {
  candidateGuides,
  pairGuide,
  confirmationCopy,
  datasetLines,
  electricalAlarmLabels,
  evidenceLimitations,
  judgmentLines,
  literatureRefs,
  operatorSteps,
  showThermalDetail,
  storedModelMessage,
  visibleLimitations,
} from "@/lib/asset-detail-copy";
import { formatConfidence } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cpLabel } from "@/lib/ops-labels";
import {
  displayAssetId,
  layoutBindForScenario,
  layoutId,
  type SiteId,
} from "@/lib/site-layout";
import type { FieldConfirmation, WorklistItem } from "@/lib/types";

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-4">
      <h3 className="text-sm text-muted">{title}</h3>
      <div className="mt-1 text-sm leading-6 text-ink">{children}</div>
    </section>
  );
}

export function AssetDetail({
  siteId,
  asset,
  onBack,
  onConfirmed,
  onStatusSaved,
}: {
  siteId: SiteId;
  asset: WorklistItem;
  onBack: () => void;
  onConfirmed: () => void;
  onStatusSaved: () => void;
}) {
  const { t } = useI18n();
  const [openImage, setOpenImage] = useState(false);
  const [userClass, setUserClass] = useState("");
  const [confirmation, setConfirmation] = useState<FieldConfirmation | null>(asset.field_confirmation);
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const place = layoutBindForScenario(siteId, asset.scenario_id);
  const thermal = showThermalDetail(asset);
  const uncertain = thermal && (asset.cp_status === "top2" || asset.cp_status === "uncertain");
  const guides = thermal ? candidateGuides(asset, t) : [];
  const pair = thermal ? pairGuide(asset, t) : null;
  const steps = operatorSteps(asset, t);
  const reasons = judgmentLines(asset, t);
  const notices = visibleLimitations(asset, place != null, t);
  const alarms = electricalAlarmLabels(asset, t);
  const modelMessage = storedModelMessage(asset);
  const saved = confirmation ? confirmationCopy(confirmation, t) : null;

  useEffect(() => {
    setConfirmation(asset.field_confirmation);
    setUserClass("");
    setFormError(null);
  }, [asset.scenario_id, asset.field_confirmation]);

  const save = async () => {
    setPending(true);
    setFormError(null);
    try {
      const next = await saveFieldConfirmation(asset.scenario_id, userClass);
      setConfirmation(next);
      setUserClass("");
      onConfirmed();
    } catch {
      setFormError("detail.err.save");
    } finally {
      setPending(false);
    }
  };

  const reset = async () => {
    setPending(true);
    setFormError(null);
    try {
      await resetFieldConfirmation(asset.scenario_id);
      setConfirmation(null);
      onConfirmed();
    } catch {
      setFormError("detail.err.reset");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-auto rounded-lg border border-black/[0.06] bg-white px-4 py-4">
      <button
        type="button"
        onClick={onBack}
        className="mb-3 self-start text-sm text-muted underline-offset-4 hover:text-ink hover:underline"
      >
        {t("detail.back")}
      </button>

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-medium text-ink">{displayAssetId(asset.asset_id)}</h2>
          <p className="mt-0.5 text-sm text-muted">{thermal ? t("detail.thermal") : t("detail.circuit")}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <SafetyStatusBadge grade={asset.safety_grade} />
          {thermal ? <InspectionPriorityBadge priority={asset.inspection_priority} /> : null}
          {asset.safety_grade ? <span className="text-xs text-muted">{t("detail.grade", { grade: asset.safety_grade })}</span> : null}
        </div>
      </div>

      <div className="mt-3">
        <WorkStatusControl
          scenarioId={asset.scenario_id}
          status={asset.work_status ?? "todo"}
          onSaved={onStatusSaved}
          layout="inline"
        />
      </div>

      {notices.length > 0 ? (
        <ul className="mt-3 space-y-1 rounded-md bg-card px-3 py-2 text-xs leading-5 text-ink">
          {notices.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}

      {thermal && asset.thermal_image_url ? (
        <div className="mt-4">
          <ThermalPreview
            imageUrl={asset.thermal_image_url}
            label={displayAssetId(asset.asset_id)}
            compact
            onOpen={() => setOpenImage(true)}
          />
        </div>
      ) : thermal ? (
        <p className="mt-4 text-sm text-muted">{t("detail.noImage")}</p>
      ) : null}

      {uncertain ? (
        <section className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5">
          <h3 className="text-sm font-medium text-amber-950">{t("detail.fieldNeededTitle")}</h3>
          <p className="mt-1 text-sm text-amber-950">{cpLabel(asset.cp_status, t)}</p>
          {modelMessage ? <p className="mt-1 text-sm leading-6 text-ink">{modelMessage}</p> : null}
          <ul className="mt-2 space-y-2">
            {guides.map((guide) => (
              <li key={guide.className} className="text-sm leading-6 text-ink">
                <span className="font-medium">{guide.className}</span>
                {guide.label !== guide.className ? <span className="text-muted"> · {guide.label}</span> : null}
                {guide.action ? <span className="mt-0.5 block">{guide.action}</span> : null}
                {guide.pages ? <span className="block text-xs text-muted">{t("detail.pages", { pages: guide.pages })}</span> : null}
              </li>
            ))}
          </ul>
          {pair ? (
            <div className="mt-2 space-y-1 border-t border-amber-200 pt-2">
              <p className="font-medium text-amber-950">{t("detail.features")}</p>
              <ul className="space-y-1">
                {pair.features.map((feature) => (
                  <li key={feature.className}>
                    <span className="font-medium">{feature.className}</span>
                    <span className="mt-0.5 block">{feature.text}</span>
                  </li>
                ))}
              </ul>
              <p className="font-medium text-amber-950">{t("detail.distinction")}</p>
              <p>{pair.distinction}</p>
              {pair.review ? <p className="text-xs text-amber-950">{t("detail.reviewPrefix", { text: pair.review })}</p> : null}
            </div>
          ) : null}
          {confirmation ? (
            <p className="mt-2 text-sm text-ink">{t("overview.fieldVerified", { cls: confirmation.user_class })}</p>
          ) : (
            <p className="mt-2 text-xs text-amber-950">{t("detail.noFieldClass")}</p>
          )}
        </section>
      ) : null}

      {thermal ? (
        <Block title={t("detail.diagnosis")}>
          <div className="flex flex-wrap items-center gap-2">
            <AnomalyTypeBadge predictedClass={asset.predicted_class} />
            <span>{cpLabel(asset.cp_status, t)}</span>
            {asset.candidate_set.length > 0 ? <span>{asset.candidate_set.join(" / ")}</span> : null}
          </div>
          <p className="text-muted">{t("detail.confidence", { value: asset.top1_prob == null ? "—" : formatConfidence(asset.top1_prob) })}</p>
          {asset.rank != null ? <p>{t("detail.rank", { rank: asset.rank })}</p> : null}
        </Block>
      ) : (
        <Block title={t("detail.electrical")}>
          {alarms.length > 0 ? (
            <p>{alarms.join(" · ")}</p>
          ) : asset.input?.arc?.status === "negative" ? (
            <p>{t("detail.arcClear")}</p>
          ) : (
            <p>{t("detail.noElectrical")}</p>
          )}
        </Block>
      )}

      <Block title={t("detail.location")}>
        {place ? (
          <p>{layoutId(place.array, place.row, place.col)}</p>
        ) : (
          <p>{t("detail.locationUnknown")}</p>
        )}
      </Block>

      {steps.length > 0 ? (
        <Block title={t("detail.recommended")}>
          <ul className="list-disc space-y-1 pl-4">
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
        </Block>
      ) : null}

      {thermal ? (
        <Block title={t("detail.field")}>
          {saved ? (
            <div className="mb-2">
              <p>{t("overview.fieldVerified", { cls: confirmation?.user_class ?? "" })}</p>
              {saved.action ? <p>{saved.action}</p> : null}
              {saved.mismatch ? (
                <p className="text-muted">{t("detail.mismatch")}</p>
              ) : (
                <p className="text-muted">{t("detail.kept")}</p>
              )}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <input
              value={userClass}
              onChange={(event) => setUserClass(event.target.value)}
              aria-label={t("detail.fieldPlaceholder")}
              placeholder={t("detail.fieldPlaceholder")}
              className="min-w-0 flex-1 rounded border border-black/10 px-2 py-1"
            />
            <button
              type="button"
              disabled={pending || userClass.trim() === ""}
              onClick={() => void save()}
              className="rounded bg-ink px-3 py-1 text-white disabled:opacity-50"
            >
              {confirmation ? t("detail.correct") : t("detail.save")}
            </button>
            {confirmation ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => void reset()}
                className="rounded border border-black/10 px-3 py-1"
              >
                {t("detail.reset")}
              </button>
            ) : null}
          </div>
          {formError ? <p className="mt-1 text-muted">{t(formError)}</p> : null}
        </Block>
      ) : null}

      {reasons.length > 0 ? (
        <Block title={t("detail.reasons")}>
          <ul className="list-disc space-y-1 pl-4">
            {reasons.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Block>
      ) : null}

      <details className="mt-4 rounded-md bg-card px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium text-ink">{t("plan.evidence")}</summary>
        <div className="mt-3 space-y-3 text-sm leading-6 text-ink">
          <div>
            <h3 className="text-xs uppercase tracking-wide text-muted">{t("detail.sources")}</h3>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              {datasetLines(asset, t).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-xs uppercase tracking-wide text-muted">{t("detail.limits")}</h3>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              {evidenceLimitations(asset, t).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-xs uppercase tracking-wide text-muted">{t("detail.literature")}</h3>
            {literatureRefs(asset, t).length === 0 ? (
              <p className="mt-1 text-muted">{t("detail.noLiterature")}</p>
            ) : (
              <ul className="mt-1 space-y-2">
                {literatureRefs(asset, t).map((ref) => (
                  <li key={`${ref.title}-${ref.detail}`}>
                    <span className="font-medium">{ref.title}</span>
                    <span className="block text-muted">{ref.detail}</span>
                    {ref.url ? (
                      <a className="underline" href={ref.url} target="_blank" rel="noreferrer">
                        {ref.url}
                      </a>
                    ) : null}
                    {ref.note ? <span className="block text-muted">{ref.note}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-xs text-muted">{t("detail.recordId", { id: asset.scenario_id })}</p>
        </div>
      </details>

      {openImage && asset.thermal_image_url ? (
        <button
          type="button"
          className="fixed inset-0 z-50 grid place-items-center bg-ink/70 p-6"
          onClick={() => setOpenImage(false)}
        >
          <ThermalPreview imageUrl={asset.thermal_image_url} label={displayAssetId(asset.asset_id)} className="max-h-[80vh] max-w-3xl" />
        </button>
      ) : null}
    </div>
  );
}
