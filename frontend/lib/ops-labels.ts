import { translate, type CopyFn } from "./i18n-dict";
import type { CpStatus, SafetyGrade } from "./types";

const en: CopyFn = (key, vars) => translate("en", key, vars);

export function gradeLabel(grade: SafetyGrade, t: CopyFn = en) {
  switch (grade) {
    case "A":
      return t("grade.A");
    case "B":
      return t("grade.B");
    case "C":
      return t("grade.C");
    default:
      return t("grade.review");
  }
}

export function safetyStatusLabel(grade: SafetyGrade, t: CopyFn = en) {
  switch (grade) {
    case "A":
      return t("safety.A");
    case "B":
      return t("safety.B");
    case "C":
      return t("safety.C");
    default:
      return t("safety.none");
  }
}

export function cpLabel(status: CpStatus, t: CopyFn = en) {
  switch (status) {
    case "single":
      return t("cp.single");
    case "top2":
      return t("cp.top2");
    case "uncertain":
      return t("cp.uncertain");
    default:
      return t("cp.none");
  }
}

export function queueLabel(queue: string, t: CopyFn = en) {
  switch (queue) {
    case "urgent":
      return t("queue.urgent");
    case "inspection":
      return t("queue.inspection");
    case "review":
      return t("queue.review");
    case "excluded":
      return t("queue.excluded");
    default:
      return queue;
  }
}

export function priorityLabel(priority: string | null | undefined, t: CopyFn = en) {
  if (priority === "High" || priority === "Medium" || priority === "Low") return t(`priority.${priority}`);
  return t("priority.NA");
}
