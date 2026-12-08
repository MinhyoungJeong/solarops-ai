"""Project inspection-priority policy. Does not change safety grades.

High / Medium / Low / N/A are this project's reading of IEA PVPS failure
characteristics. They are not an official IEA grade and not Raptor Maps priority.
"""

from __future__ import annotations

from typing import Dict, Optional, Tuple

from app.safety.dto import SafetyAssessment, ThermalPrediction

POLICY_VERSION = "project-inspection-priority-2026-12"

PRIORITY_RANK = {"High": 0, "Medium": 1, "Low": 2, "N/A": 3}

# Confirmed project policy for every ISM class.
CLASS_PRIORITY: Dict[str, str] = {
    "Offline-Module": "High",
    "Cracking": "High",
    "Diode": "Medium",
    "Diode-Multi": "Medium",
    "Cell": "Medium",
    "Cell-Multi": "Medium",
    "Hot-Spot": "Medium",
    "Hot-Spot-Multi": "Medium",
    "Soiling": "Low",
    "Shadowing": "Low",
    "Vegetation": "Low",
    "No-Anomaly": "N/A",
}

RULE_ID = {"High": "P1", "Medium": "P2", "Low": "P3", "N/A": "P4"}

IEA_PVFS = {
    "name": "Photovoltaic Failure Fact Sheets (PVFS)",
    "publisher": "IEA PVPS Task 13",
    "report_number": "T13-30:2025",
    "url": "https://iea-pvps.org/wp-content/uploads/2025/02/IEA-PVPS-T13-30-2025-PVFS-ANNEX-Degradation-and-Failure.pdf",
}

ISM_README = {
    "name": "InfraredSolarModules",
    "publisher": "Raptor Maps",
    "report_number": "README",
    "url": "https://github.com/RaptorMaps/InfraredSolarModules",
}

# Pages are only those named in the inspection-priority specification.
_CLASS_PAGES = {
    "Offline-Module": "p.59",
    "Cracking": "pp.33–35",
    "Diode": "pp.51–52, p.59",
    "Diode-Multi": "pp.51–52, p.59",
    "Cell": "pp.58–59",
    "Cell-Multi": "pp.58–59",
    "Hot-Spot": "pp.58–60",
    "Hot-Spot-Multi": "pp.58–60",
    "Soiling": "pp.61–62",
    "Shadowing": "p.75",
    "Vegetation": "p.75",
}

_CLASS_ACTION = {
    "Offline-Module": "배선 연결 및 전압·전류 확인",
    "Cracking": "표면 손상 및 절연 상태 확인",
    "Diode": "바이패스 다이오드 관련 전기적 검사",
    "Diode-Multi": "복수 바이패스 영역 확인. 활성화와 고장을 구분",
    "Cell": "셀 단위 열적 이상 원인 확인",
    "Cell-Multi": "복수 셀의 열적 이상 원인 확인",
    "Hot-Spot": "국부 과열 원인 확인",
    "Hot-Spot-Multi": "복수 국부 과열 원인 확인",
    "Soiling": "오염 상태 및 세정 필요성 확인",
    "Shadowing": "음영 발생 원인 확인",
    "Vegetation": "식생 및 차광 영향 확인",
}

_ELECTRICAL_METHODS = {
    "open_circuit_continuity_check",
    "short_circuit_protection_check",
    "electrical_over_thermal_normal",
}


def class_priority(predicted_class: Optional[str]) -> Optional[str]:
    if predicted_class is None:
        return None
    return CLASS_PRIORITY.get(predicted_class)


def priority_confirmed(predicted_class: Optional[str]) -> bool:
    """True when the class is in the confirmed 12-class policy, including N/A."""

    if predicted_class is None:
        return False
    return predicted_class in CLASS_PRIORITY


def source_refs(predicted_class: Optional[str]) -> Tuple[dict, ...]:
    if predicted_class == "No-Anomaly" or predicted_class is None:
        return (
            {
                **ISM_README,
                "pages": "class definitions",
                "note": "열화상 라벨 출처. Raptor Maps Default Priority는 사용하지 않음.",
            },
        )
    pages = _CLASS_PAGES.get(predicted_class or "")
    if pages is None:
        return ()
    return (
        {
            **IEA_PVFS,
            "pages": pages,
            "note": "문헌의 결함 특성과 점검 원칙을 참고한 프로젝트 자체 중요도. IEA 공식 등급이 아님.",
        },
    )


def literature_action(predicted_class: Optional[str]) -> Optional[str]:
    if predicted_class is None:
        return None
    return _CLASS_ACTION.get(predicted_class)


def _electrical_action(assessment: SafetyAssessment) -> Optional[str]:
    for item in assessment.recommended_inspections:
        if item.method in _ELECTRICAL_METHODS:
            return item.reason
    return None


def recommended_action(
    thermal: Optional[ThermalPrediction],
    assessment: SafetyAssessment,
) -> str:
    """Literature action for a confirmed thermal class.

    No-Anomaly keeps the existing electrical inspection wording when that
    finding is present. A thermal label alone does not confirm the cause.
    """

    predicted = None if thermal is None else thermal.predicted_class
    electrical = _electrical_action(assessment)
    if predicted == "No-Anomaly" or predicted is None:
        if electrical:
            return electrical
        if predicted == "No-Anomaly":
            return "열화상 후보는 정상. 전기·안전 평가는 별도이며, 열화상 정상만으로 종결하지 않음."
        return "열화상 정보가 없음. 기존 안전 평가 문구만 사용."
    action = literature_action(predicted)
    if action is None:
        return "이 클래스의 점검 중요도 정책이 확정되지 않음. 검토 필요."
    if predicted == "Cracking":
        return (
            f"{action}. 열화상 Cracking만으로 유리 파손이나 절연 이상이 확정된 것은 아님."
        )
    if electrical:
        return f"{action}. 전기적 이상 문구는 기존 안전 평가를 유지: {electrical}"
    return f"{action}. 열화상 패턴만으로 고장 원인을 확정하지 않음."


def why_priority(
    *,
    assessment: SafetyAssessment,
    predicted_class: Optional[str],
    inspection_priority: Optional[str],
    priority_status: str,
    verified_loss: Optional[float],
    loss_reason: str,
    cp_status: Optional[str],
) -> Tuple[str, ...]:
    lines = [f"Safety Grade: {assessment.safety_grade or 'null'}. " + " ".join(assessment.rationale[:2])]
    if inspection_priority is None:
        lines.append("Inspection Priority: 확정된 클래스 정책이 없어 검토 필요.")
    else:
        lines.append(
            f"Inspection Priority: {inspection_priority}. "
            "IEA PVPS 문헌의 결함 특성과 점검 원칙을 참고한 프로젝트 자체 정책이며 "
            "IEA 공식 등급이 아니다."
        )
    if predicted_class == "Cracking":
        lines.append(
            "Cracking High는 표면 손상과 모듈 보호 기능 확인을 앞세운 예방적 정책이다. "
            "유리 파손이나 절연 이상을 확정하지 않는다."
        )
    if verified_loss is None:
        lines.append(f"출력 저하율: 정렬에 사용하지 않음 ({loss_reason}). null을 0%로 두지 않음.")
    else:
        lines.append("출력 저하율: 같은 자산의 유사 일사량 정상 기준이 검증된 값만 정렬에 사용.")
    if cp_status == "top2":
        lines.append("CP top2: 결함 유형이 둘이다. 진단 검토이며 모델 자체가 고장난 뜻은 아니다.")
    elif cp_status == "uncertain":
        lines.append("CP uncertain: 예측 집합이 3개 이상이라 확인 필요. 안전 등급을 열화상만으로 올리지 않음.")
    elif cp_status == "single":
        lines.append("CP single: 후보는 하나. 이 상태만으로 진단이 불확실하다고 표시하지 않음.")
    lines.append(f"정책 상태: {priority_status}.")
    return tuple(lines)


def priority_fields(thermal: Optional[ThermalPrediction]) -> Tuple[Optional[str], str, Optional[str]]:
    """Return priority, status, rule id."""

    predicted = None if thermal is None else thermal.predicted_class
    if predicted is None:
        return "N/A", "확정된 자체 정책", "P4"
    level = class_priority(predicted)
    if level is None:
        return None, "검토 필요", None
    return level, "확정된 자체 정책", RULE_ID[level]
