import { messages, translate, type CopyFn } from "@/lib/i18n-dict";
import { safetyStatusLabel } from "@/lib/ops-labels";
import type { FieldConfirmation, WorklistItem } from "@/lib/types";

const koCopy: CopyFn = (key, vars) => translate("ko", key, vars);

function known(key: string) {
  return Boolean(messages.en[key]);
}

function classDisplay(name: string, t: CopyFn) {
  const key = `class.${name}.label`;
  return known(key) ? t(key) : name;
}

function classAction(name: string, t: CopyFn) {
  const key = `class.${name}.action`;
  return known(key) ? t(key) : null;
}

/**
 * Display copy for AssetDetail. Reads stored measurements, CP sets, and the
 * existing class actions. Does not assign grades, ranks, or queues.
 */

const IEA = {
  title: "Photovoltaic Failure Fact Sheets (PVFS)",
  report: "IEA PVPS Task 13, T13-30:2025",
  url: "https://iea-pvps.org/wp-content/uploads/2025/02/IEA-PVPS-T13-30-2025-PVFS-ANNEX-Degradation-and-Failure.pdf",
};

const ISM = {
  title: "InfraredSolarModules",
  publisher: "Raptor Maps",
  url: "https://github.com/RaptorMaps/InfraredSolarModules",
};

const CLASS_GUIDE: Record<string, { action: string; pages: string; label: string }> = {
  "Offline-Module": { action: "배선 연결과 전압·전류를 확인합니다.", pages: "p.59", label: "오프라인 모듈" },
  Cracking: { action: "표면 손상과 절연 상태를 확인합니다.", pages: "pp.33–35", label: "크래킹" },
  Diode: { action: "바이패스 다이오드 관련 전기 검사를 진행합니다.", pages: "pp.51–52, p.59", label: "다이오드" },
  "Diode-Multi": {
    action: "여러 바이패스 영역을 확인하고, 정상 동작과 고장을 구분합니다.",
    pages: "pp.51–52, p.59",
    label: "다중 다이오드",
  },
  Cell: { action: "셀 단위 열 이상의 원인을 확인합니다.", pages: "pp.58–59", label: "셀" },
  "Cell-Multi": { action: "여러 셀의 열 이상 원인을 확인합니다.", pages: "pp.58–59", label: "다중 셀" },
  "Hot-Spot": { action: "국부 과열의 원인을 확인합니다.", pages: "pp.58–60", label: "핫스팟" },
  "Hot-Spot-Multi": { action: "여러 곳의 국부 과열 원인을 확인합니다.", pages: "pp.58–60", label: "다중 핫스팟" },
  Soiling: { action: "오염 상태와 세정 필요성을 확인합니다.", pages: "pp.61–62", label: "오염" },
  Shadowing: { action: "음영의 원인을 확인합니다.", pages: "p.75", label: "음영" },
  Vegetation: { action: "식생과 차광 영향을 확인합니다.", pages: "p.75", label: "식생" },
};

export type LiteratureRef = {
  title: string;
  detail: string;
  url?: string;
  note?: string;
};

export type CandidateGuide = {
  className: string;
  label: string;
  action: string | null;
  pages: string | null;
};

type Channel = { status?: string; provenance?: string } | null | undefined;

function thermalOf(asset: WorklistItem) {
  return asset.input?.thermal ?? null;
}

function electricalOf(asset: WorklistItem) {
  return asset.input?.electrical ?? null;
}

export function hasThermalData(asset: WorklistItem) {
  return thermalOf(asset) != null || (asset.predicted_class != null && asset.predicted_class !== "");
}

export function showThermalDetail(asset: WorklistItem) {
  return asset.asset_type === "panel" && hasThermalData(asset);
}

function methods(asset: WorklistItem) {
  return new Set((asset.assessment?.recommended_inspections ?? []).map((item) => item.method));
}

function pattern(asset: WorklistItem) {
  return electricalOf(asset)?.pattern ?? "not_measured";
}

function candidates(asset: WorklistItem) {
  const fromThermal = thermalOf(asset)?.candidate_set;
  if (fromThermal && fromThermal.length > 0) return fromThermal;
  return asset.candidate_set ?? [];
}

function cp(asset: WorklistItem) {
  return thermalOf(asset)?.uncertainty_status ?? asset.cp_status;
}

function patternLabel(value: string, t: CopyFn) {
  const key = `pattern.${value}`;
  return known(key) ? t(key) : null;
}

function positive(channel: Channel) {
  return channel?.status === "positive";
}

export type PairGuide = {
  features: { className: string; text: string }[];
  distinction: string;
  review: string | null;
  source: string;
};

const PAIR_GUIDES: Record<string, { features: { className: string; key: string }[]; distinction: string; review: string | null; source: string }> = {
  "Cell | Cell-Multi": {
    features: [
      { className: "Cell", key: "pair.cell.text" },
      { className: "Cell-Multi", key: "pair.cellMulti.text" },
    ],
    distinction: "pair.cell.distinction",
    review: "pair.cell.review",
    source: "PVFS 1-19 예 4·예 7",
  },
  "No-Anomaly | Offline-Module": {
    features: [
      { className: "Offline-Module", key: "pair.offline.text" },
      { className: "No-Anomaly", key: "pair.noAnomaly.text" },
    ],
    distinction: "pair.offline.distinction",
    review: null,
    source: "PVFS 1-19 예 1",
  },
  "Cell | Vegetation": {
    features: [
      { className: "Cell", key: "pair.vegCell.text" },
      { className: "Vegetation", key: "pair.veg.text" },
    ],
    distinction: "pair.vegCell.distinction",
    review: "pair.vegCell.review",
    source: "PVFS 1-19 예 7, PVFS 3-3",
  },
  "Cell-Multi | Cracking": {
    features: [
      { className: "Cell-Multi", key: "pair.cellMulti.short" },
      { className: "Cracking", key: "pair.crack.text" },
    ],
    distinction: "pair.crack.distinction",
    review: "pair.crack.review",
    source: "PVFS 1-1, PVFS 1-8, PVFS 1-19 예 9",
  },
  "Cell-Multi | Vegetation": {
    features: [
      { className: "Cell-Multi", key: "pair.cellMulti.short" },
      { className: "Vegetation", key: "pair.vegMulti.text" },
    ],
    distinction: "pair.vegMulti.distinction",
    review: "pair.vegMulti.review",
    source: "PVFS 1-19 예 4, PVFS 3-3",
  },
};

function pairKey(names: string[]) {
  if (names.length !== 2) return null;
  return [...names].sort().join(" | ");
}

export function pairGuide(asset: WorklistItem, t: CopyFn = koCopy): PairGuide | null {
  const key = pairKey(candidates(asset));
  const guide = key ? PAIR_GUIDES[key] : null;
  if (!guide) return null;
  return {
    features: guide.features.map((feature) => ({ className: feature.className, text: t(feature.key) })),
    distinction: t(guide.distinction),
    review: guide.review ? t(guide.review) : null,
    source: guide.source,
  };
}

export function candidateGuides(asset: WorklistItem, t: CopyFn = koCopy): CandidateGuide[] {
  return candidates(asset).map((name) => ({
    className: name,
    label: classDisplay(name, t),
    action: classAction(name, t),
    pages: CLASS_GUIDE[name]?.pages ?? null,
  }));
}

export function electricalAlarmLabels(asset: WorklistItem, t: CopyFn = koCopy) {
  const labels: string[] = [];
  if (positive(asset.input?.arc)) labels.push(t("alarm.arc"));
  if (positive(asset.input?.insulation)) labels.push(t("alarm.insulation"));
  if (positive(asset.input?.ground)) labels.push(t("alarm.ground"));
  const electrical = patternLabel(pattern(asset), t);
  if (electrical) labels.push(electrical);
  return labels;
}

export function operatorSteps(asset: WorklistItem, t: CopyFn = koCopy) {
  const steps: string[] = [];
  const planned = methods(asset);
  if (planned.has("emergency_arc_check")) steps.push(t("step.arc"));
  if (planned.has("insulation_or_ground_check")) steps.push(t("step.insulation"));
  if (planned.has("open_circuit_continuity_check")) steps.push(t("step.open"));
  if (planned.has("short_circuit_protection_check")) steps.push(t("step.short"));
  if (planned.has("electrical_over_thermal_normal")) steps.push(t("step.electricalOverThermal"));

  const status = cp(asset);
  const predicted = thermalOf(asset)?.predicted_class ?? asset.predicted_class;
  if (showThermalDetail(asset) && status !== "top2" && status !== "uncertain" && predicted && predicted !== "No-Anomaly") {
    const action = classAction(predicted, t);
    if (action) steps.push(action);
    if (predicted === "Cracking") steps.push(t("class.crackingLimit"));
  }
  if (planned.has("thermal_retake")) steps.push(t("step.retake"));
  if (steps.length === 0 && asset.input?.arc?.status === "negative") steps.push(t("step.arcNegative"));
  return steps;
}

export function overviewActionLine(asset: WorklistItem, t: CopyFn = koCopy) {
  const planned = methods(asset);
  if (planned.has("emergency_arc_check")) return t("action.arc");
  if (planned.has("insulation_or_ground_check") && !showThermalDetail(asset)) {
    const bits = [
      positive(asset.input?.insulation) ? t("alarm.insulation") : null,
      positive(asset.input?.ground) ? t("alarm.ground") : null,
    ].filter((item): item is string => Boolean(item));
    return bits.length > 0 ? t("action.circuitBits", { bits: bits.join("·") }) : t("action.circuitBoth");
  }

  const predicted = thermalOf(asset)?.predicted_class ?? asset.predicted_class;
  const electrical = pattern(asset);
  const status = cp(asset);
  const open = electrical === "open_circuit" && planned.has("open_circuit_continuity_check");
  const shorted = electrical === "short_circuit" && planned.has("short_circuit_protection_check");

  if (showThermalDetail(asset) && (status === "top2" || status === "uncertain")) {
    const thermalBit = planned.has("thermal_retake") ? t("action.thermalRetake") : t("action.thermalCandidates");
    if (open) return t("action.andConnection", { task: thermalBit });
    if (shorted) return t("action.andProtection", { task: thermalBit });
    return thermalBit;
  }
  if (predicted === "Diode" && open) return t("action.diodeOpen");
  if (predicted === "No-Anomaly" && open) return t("action.openString");
  if (predicted === "No-Anomaly" && shorted) return t("action.shortProtection");

  const taskKey = predicted ? `task.${predicted}` : "";
  const task = taskKey && known(taskKey) ? t(taskKey) : "";
  if (task && open) return t("action.andConnection", { task });
  if (task && shorted) return t("action.andProtection", { task });
  if (task) return task;
  if (open) return t("action.openString");
  if (shorted) return t("action.shortProtection");
  if (planned.has("thermal_retake")) return t("action.thermalRetake");
  return "";
}

export function judgmentLines(asset: WorklistItem, t: CopyFn = koCopy) {
  const lines: string[] = [];
  const arc = asset.input?.arc;
  const thermal = thermalOf(asset);
  const status = cp(asset);
  const predicted = thermal?.predicted_class ?? asset.predicted_class;
  const names = candidates(asset);
  const electrical = pattern(asset);
  const electricalName = patternLabel(electrical, t);
  const severe = electrical === "open_circuit" || electrical === "short_circuit";

  if (positive(arc)) lines.push(t("judge.arc"));
  if (positive(asset.input?.insulation) || positive(asset.input?.ground)) {
    const kind = [
      positive(asset.input?.insulation) ? t("alarm.insulation") : null,
      positive(asset.input?.ground) ? t("alarm.ground") : null,
    ]
      .filter(Boolean)
      .join("·");
    lines.push(t("judge.circuit", { kind }));
  }

  if (showThermalDetail(asset) && status === "top2" && names.length > 0) {
    lines.push(t("judge.top2", { names: names.join(t("join.or")) }));
  } else if (showThermalDetail(asset) && status === "uncertain" && names.length > 0) {
    lines.push(
      t(asset.safety_grade == null ? "judge.uncertainNoGrade" : "judge.uncertainKeep", {
        names: names.join(", "),
      }),
    );
  } else if (showThermalDetail(asset) && predicted && predicted !== "No-Anomaly" && severe && electricalName) {
    lines.push(t("judge.withElectrical", { label: classDisplay(predicted, t), pattern: electricalName }));
  } else if (showThermalDetail(asset) && predicted === "No-Anomaly" && severe && electricalName) {
    lines.push(t("judge.noAnomalyElectrical", { pattern: electricalName }));
  } else if (showThermalDetail(asset) && predicted && predicted !== "No-Anomaly" && status === "single") {
    lines.push(t("judge.single", { label: classDisplay(predicted, t) }));
    if (asset.safety_grade === "C") lines.push(t("judge.routine"));
  }

  if (electrical === "shading" && asset.safety_grade === "C") lines.push(t("judge.shading"));
  if (showThermalDetail(asset) && status === "top2" && severe && electricalName) {
    lines.push(t("judge.electricalStatus", { pattern: electricalName, status: safetyStatusLabel(asset.safety_grade, t) }));
  }
  if (arc?.status === "negative" && asset.asset_type !== "panel") lines.push(t("judge.arcNegative"));
  if (asset.queue === "excluded" && asset.asset_type !== "panel") lines.push(t("judge.excluded"));
  return lines;
}

export function visibleLimitations(asset: WorklistItem, locationKnown: boolean, t: CopyFn = koCopy) {
  const notes: string[] = [];
  notes.push(locationKnown ? t("limit.sim") : t("limit.unknown"));
  if (asset.input?.arc?.provenance === "lab_label") {
    notes.push(t("limit.arcLab"));
  }
  const insulation = asset.input?.insulation;
  const ground = asset.input?.ground;
  if (
    (insulation?.status === "positive" && insulation.provenance === "simulated") ||
    (ground?.status === "positive" && ground.provenance === "simulated")
  ) {
    notes.push(t("limit.simulatedElectrical"));
  }
  if (electricalOf(asset)?.provenance === "virtual_bind") {
    notes.push(t("limit.virtualBind"));
  } else if (asset.virtual_bind && showThermalDetail(asset) && electricalOf(asset)?.provenance === "measured") {
    notes.push(t("limit.virtualImage"));
  }
  if (asset.scenario_id === "C-NA-OC" || asset.scenario_id === "S8" || asset.scenario_id === "D-NA") {
    notes.push(t("limit.offlineLabel"));
  }
  return notes;
}

function provenanceLabel(value: string | undefined, t: CopyFn) {
  const key = value ? `prov.${value}` : "";
  return key && known(key) ? t(key) : null;
}

export function datasetLines(asset: WorklistItem, t: CopyFn = koCopy) {
  const lines: string[] = [];
  const arc = asset.input?.arc;
  if (arc && (arc.status === "positive" || arc.status === "negative")) {
    const source = provenanceLabel(arc.provenance, t);
    lines.push(
      t("data.arc", {
        state: arc.status === "positive" ? t("data.arcOn") : t("data.arcOff"),
        source: source ? `, ${source}` : "",
        window: arc.window_id ? t("data.window", { id: arc.window_id }) : "",
      }),
    );
  }
  const electrical = electricalOf(asset);
  const electricalName = patternLabel(electrical?.pattern ?? "", t);
  if (electrical && electricalName) {
    const source = provenanceLabel(electrical.provenance, t);
    lines.push(
      t("data.electrical", {
        name: electricalName,
        source: source ? `, ${source}` : "",
        label: electrical.label_text ? t("data.label", { text: electrical.label_text }) : "",
      }),
    );
  }
  for (const [name, channel] of [
    [t("alarm.insulation"), asset.input?.insulation],
    [t("alarm.ground"), asset.input?.ground],
  ] as const) {
    if (channel && channel.status !== "not_measured" && channel.status !== "unknown") {
      const source = provenanceLabel(channel.provenance, t);
      lines.push(
        t("data.channel", {
          name,
          state: channel.status === "positive" ? t("data.alarm") : t("data.clear"),
          source: source ? `, ${source}` : "",
        }),
      );
    }
  }
  const thermal = thermalOf(asset);
  if (thermal) {
    lines.push(
      t("data.thermal", {
        cls: thermal.predicted_class,
        candidates: candidates(asset).join(" / ") || thermal.predicted_class,
      }),
    );
    if (thermal.model_version) lines.push(t("data.model", { version: thermal.model_version }));
  }
  return lines;
}

export function evidenceLimitations(asset: WorklistItem, t: CopyFn = koCopy, locationKnown = false) {
  const lines: string[] = [];
  const status = cp(asset);
  if (status === "single") lines.push(t("evidence.single"));
  else if (status === "top2") lines.push(t("evidence.top2"));
  else if (status === "uncertain") lines.push(t("evidence.uncertain"));
  const gaps = asset.assessment?.info_gap ?? [];
  if (gaps.some((gap) => gap.endsWith("not_measured") || gap.endsWith("unknown"))) lines.push(t("evidence.gaps"));
  if (asset.power_loss_ratio == null) lines.push(t("evidence.noLoss"));
  if (electricalOf(asset)?.current_clipped) lines.push(t("evidence.clipped"));
  const predicted = thermalOf(asset)?.predicted_class ?? asset.predicted_class;
  if (asset.scenario_id === "S6" || asset.scenario_id === "D-UNC") lines.push(t("evidence.ismMissing"));
  if (predicted === "Cracking") lines.push(t("evidence.cracking"));
  if (showThermalDetail(asset)) {
    lines.push(t("evidence.policy"));
    lines.push(t("evidence.ism"));
  }
  lines.push(...visibleLimitations(asset, locationKnown, t));
  if (asset.asset_type !== "panel" && asset.safety_grade === "A") lines.push(t("map.circuitNote"));
  return lines;
}

export function literatureRefs(asset: WorklistItem, t: CopyFn = koCopy): LiteratureRef[] {
  if (!showThermalDetail(asset)) return [];
  const refs: LiteratureRef[] = [];
  const byPages = new Map<string, string[]>();
  for (const guide of candidateGuides(asset, t)) {
    if (!guide.pages) continue;
    const names = byPages.get(guide.pages) ?? [];
    if (!names.includes(guide.className)) names.push(guide.className);
    byPages.set(guide.pages, names);
  }
  for (const [pages, names] of Array.from(byPages.entries())) {
    refs.push({
      title: IEA.title,
      detail: `${IEA.report}, ${names.join(", ")}, ${pages}`,
      url: IEA.url,
      note: t("lit.noteCandidate"),
    });
  }
  const pair = pairGuide(asset, t);
  if (pair) {
    refs.push({
      title: IEA.title,
      detail: `${IEA.report}, ${pair.source}`,
      url: IEA.url,
      note: t("lit.notePair"),
    });
  }
  refs.push({
    title: ISM.title,
    detail: ISM.publisher,
    url: ISM.url,
    note: pair ? t("lit.noteIsmPair") : t("lit.noteIsm"),
  });
  return refs;
}

export function confirmationCopy(confirmation: FieldConfirmation, t: CopyFn = koCopy) {
  const action = confirmation.updated_action
    .replace(/AI 예측과 CP 집합은 변경하지 않음\.?/g, "")
    .replace(/^현장 확인:\s*/g, "")
    .replace(/^현장 확인 클래스 .+?는 CP 후보 집합 밖이다\.\s*/g, "")
    .trim();
  return {
    action: action === "검토 필요" ? t("confirm.emptyAction") : action,
    mismatch: confirmation.mismatch,
  };
}

export function storedModelMessage(asset: WorklistItem) {
  const thermal = thermalOf(asset);
  const status = cp(asset);
  if (!thermal?.message || (status !== "top2" && status !== "uncertain")) return null;
  return thermal.message;
}
