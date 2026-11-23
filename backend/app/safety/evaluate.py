"""Safety-grade evaluation. Depends only on dto.py — never on a vision model."""

from __future__ import annotations

from typing import List, Optional, Tuple

from app.safety.dto import (
    AssetSnapshot,
    ChannelObservation,
    ChannelStatus,
    ElectricalObservation,
    RecommendedInspection,
    SafetyAssessment,
    SafetyGrade,
    ThermalPrediction,
)

INFO_GAP_ORDER = (
    "arc_not_measured",
    "arc_unknown",
    "insulation_not_measured",
    "insulation_unknown",
    "ground_not_measured",
    "ground_unknown",
    "electrical_not_measured",
    "electrical_unknown",
    "thermal_not_measured",
    "thermal_uncertain",
    "virtual_bind",
    "power_loss_unavailable",
)

SEVERE_ELECTRICAL = frozenset({"open_circuit", "short_circuit"})
DEGRADED_ELECTRICAL = frozenset({"shading", "degradation"})
MEASURED_ELECTRICAL = frozenset(
    {"normal", "open_circuit", "short_circuit", "shading", "degradation"}
)


def _channel(obs: Optional[ChannelObservation]) -> ChannelStatus:
    if obs is None:
        return "not_measured"
    return obs.status


def _electrical_pattern(electrical: Optional[ElectricalObservation]) -> str:
    if electrical is None:
        return "not_measured"
    return electrical.pattern


def _arc_status(snapshot: AssetSnapshot) -> ChannelStatus:
    if snapshot.arc is None:
        return "not_measured"
    return snapshot.arc.status


def thermal_confirmed_anomaly(thermal: Optional[ThermalPrediction]) -> bool:
    if thermal is None:
        return False
    if thermal.uncertainty_status not in ("single", "top2"):
        return False
    return thermal.predicted_class != "No-Anomaly"


def _collect_info_gap(snapshot: AssetSnapshot, power_loss_ratio: Optional[float]) -> Tuple[str, ...]:
    flags: List[str] = []
    arc_status = _arc_status(snapshot)
    if arc_status == "not_measured":
        flags.append("arc_not_measured")
    elif arc_status == "unknown":
        flags.append("arc_unknown")

    insulation = _channel(snapshot.insulation)
    if insulation == "not_measured":
        flags.append("insulation_not_measured")
    elif insulation == "unknown":
        flags.append("insulation_unknown")

    ground = _channel(snapshot.ground)
    if ground == "not_measured":
        flags.append("ground_not_measured")
    elif ground == "unknown":
        flags.append("ground_unknown")

    pattern = _electrical_pattern(snapshot.electrical)
    if pattern == "not_measured":
        flags.append("electrical_not_measured")
    elif pattern == "unknown":
        flags.append("electrical_unknown")

    if snapshot.thermal is None:
        flags.append("thermal_not_measured")
    elif snapshot.thermal.uncertainty_status == "uncertain":
        flags.append("thermal_uncertain")

    if snapshot.binding_provenance == "virtual_bind" or any(
        rel.provenance == "virtual_bind" or rel.relation == "virtual_bind"
        for rel in snapshot.related_assets
    ):
        flags.append("virtual_bind")

    if power_loss_ratio is None:
        flags.append("power_loss_unavailable")

    return tuple(code for code in INFO_GAP_ORDER if code in flags)


def _usable_power_loss(snapshot: AssetSnapshot) -> Optional[float]:
    ratio = snapshot.power_loss_ratio
    if ratio is None:
        return None
    electrical = snapshot.electrical
    if electrical is not None and (electrical.current_clipped or electrical.negative_power):
        return None
    if electrical is not None and electrical.power_w is not None and electrical.power_w < 0:
        return None
    return ratio


def _resolve_asset_scope(snapshot: AssetSnapshot) -> str:
    insulation_status = _channel(snapshot.insulation)
    ground_status = _channel(snapshot.ground)
    if insulation_status == "positive" or ground_status == "positive":
        if snapshot.asset_type in ("circuit", "string"):
            return snapshot.asset_type
        return "circuit"
    if _arc_status(snapshot) == "positive":
        return "circuit"
    return snapshot.asset_type


def _has_minimum_evidence(snapshot: AssetSnapshot) -> bool:
    if _arc_status(snapshot) == "negative":
        return True
    if _channel(snapshot.insulation) == "negative":
        return True
    if _channel(snapshot.ground) == "negative":
        return True
    thermal = snapshot.thermal
    if thermal is not None and thermal.uncertainty_status in ("single", "top2"):
        return True
    if _electrical_pattern(snapshot.electrical) in MEASURED_ELECTRICAL:
        return True
    return False


def _inspections(snapshot: AssetSnapshot) -> Tuple[RecommendedInspection, ...]:
    items: List[RecommendedInspection] = []
    arc_status = _arc_status(snapshot)
    if arc_status == "positive":
        items.append(
            RecommendedInspection(
                target_asset_id=snapshot.asset_id,
                asset_type="circuit",
                method="emergency_arc_check",
                reason=(
                    "회로 단위 아크 실험 정답(lab_label)이 positive이다. "
                    "자격자가 긴급 안전 확인을 하고, 특정 패널을 화재 원인으로 단정하지 않는다."
                ),
            )
        )

    if _channel(snapshot.insulation) == "positive" or _channel(snapshot.ground) == "positive":
        provenance = "measured"
        if snapshot.insulation is not None:
            provenance = snapshot.insulation.provenance
        elif snapshot.ground is not None:
            provenance = snapshot.ground.provenance
        insulation_scope = (
            snapshot.asset_type if snapshot.asset_type in ("circuit", "string") else "circuit"
        )
        items.append(
            RecommendedInspection(
                target_asset_id=snapshot.asset_id,
                asset_type=insulation_scope,
                method="insulation_or_ground_check",
                reason=(
                    f"절연 또는 지락 상태가 positive이다. 출처={provenance}. "
                    "측정 범위는 회로/스트링이며 특정 패널을 절연 불량 원인으로 단정하지 않는다. "
                    "합성 입력이면 실측으로 표시하지 않는다."
                ),
            )
        )

    pattern = _electrical_pattern(snapshot.electrical)
    if pattern == "open_circuit":
        items.append(
            RecommendedInspection(
                target_asset_id=snapshot.asset_id,
                asset_type=snapshot.asset_type,
                method="open_circuit_continuity_check",
                reason="개방회로 패턴이다. 접속·스트링 연속성과 I–V를 확인한다.",
            )
        )
    if pattern == "short_circuit":
        items.append(
            RecommendedInspection(
                target_asset_id=snapshot.asset_id,
                asset_type=snapshot.asset_type,
                method="short_circuit_protection_check",
                reason="단락 패턴이다. 보호장치를 확인하고, 클립된 전류로 손실률을 표시하지 않는다.",
            )
        )

    thermal = snapshot.thermal
    if thermal_confirmed_anomaly(thermal):
        assert thermal is not None
        candidates = ", ".join(thermal.candidate_set) or thermal.predicted_class
        items.append(
            RecommendedInspection(
                target_asset_id=snapshot.asset_id,
                asset_type="panel",
                method="thermal_field_check",
                reason=(
                    f"열화상 확정 후보: {candidates}. "
                    "유형 점수는 위험 등급에 가산하지 않으며 현장 확인한다."
                ),
            )
        )
    elif thermal is not None and thermal.uncertainty_status == "uncertain":
        items.append(
            RecommendedInspection(
                target_asset_id=snapshot.asset_id,
                asset_type="panel",
                method="thermal_retake",
                reason=(
                    "열화상 후보 집합이 uncertain이다. 재촬영·현장 확인을 권고하며 "
                    "안전 등급을 열화상만으로 상향하지 않는다."
                ),
            )
        )

    if (
        thermal is not None
        and thermal.predicted_class == "No-Anomaly"
        and thermal.uncertainty_status in ("single", "top2")
        and pattern in SEVERE_ELECTRICAL
    ):
        items.append(
            RecommendedInspection(
                target_asset_id=snapshot.asset_id,
                asset_type=snapshot.asset_type,
                method="electrical_over_thermal_normal",
                reason=(
                    "열화상 AI는 정상이나 전기 계측은 개방/단락 패턴이다. "
                    "열화상 정상만 믿고 종결하지 않는다."
                ),
            )
        )

    return tuple(items)


def _rationale(
    snapshot: AssetSnapshot,
    grade: Optional[SafetyGrade],
    electrical_severe: bool,
    electrical_degraded: bool,
    thermal_anomaly: bool,
) -> Tuple[str, ...]:
    lines: List[str] = []
    arc = snapshot.arc
    if arc is not None and arc.status == "positive":
        lines.append(
            "아크 상태=positive. 출처="
            f"{arc.provenance}(실험 정답 기반 경보 시연). 학습된 아크 탐지 결과가 아님."
        )
        lines.append("회로 단위 아크 경보이며 특정 패널의 화재 원인으로 단정하지 않음.")
        if arc.window_id:
            lines.append(f"아크 창={arc.window_id}, Target={arc.target}.")
    elif arc is not None and arc.status == "negative":
        lines.append(
            f"아크 상태=negative. 출처={arc.provenance}. "
            "이 실험 창에서 아크가 없었다는 뜻이며 설비 전체의 안전 인증이 아님."
        )
    elif _arc_status(snapshot) == "not_measured":
        lines.append("아크 채널은 not_measured이다. 미수신을 아크 없음으로 처리하지 않음.")

    if snapshot.insulation is not None and snapshot.insulation.status == "positive":
        lines.append(
            f"절연 상태=positive. 출처={snapshot.insulation.provenance}. "
            "회로/스트링 단위이며 특정 패널이 절연 불량의 원인이라고 단정하지 않음."
        )
    if snapshot.ground is not None and snapshot.ground.status == "positive":
        lines.append(
            f"지락 상태=positive. 출처={snapshot.ground.provenance}."
        )

    pattern = _electrical_pattern(snapshot.electrical)
    if electrical_severe:
        lines.append(f"전기 패턴={pattern} (safety-severe: 개방/단락).")
    elif electrical_degraded:
        lines.append(
            f"전기 패턴={pattern} (성능 저하). "
            "차광·열화는 개방/단락과 같은 안전 전기 이상으로 보지 않음."
        )
    elif pattern == "not_measured":
        lines.append("전기 계측이 없다.")

    thermal = snapshot.thermal
    if thermal_anomaly and thermal is not None:
        lines.append(
            f"열화상 확정 이상: {thermal.predicted_class}, "
            f"uncertainty_status={thermal.uncertainty_status}."
        )
    elif thermal is not None and thermal.uncertainty_status == "uncertain":
        lines.append(
            "열화상 uncertainty_status=uncertain. 위험 등급 상향에 사용하지 않음."
        )
    elif thermal is not None and thermal.predicted_class == "No-Anomaly":
        lines.append(
            f"열화상 predicted_class=No-Anomaly, "
            f"uncertainty_status={thermal.uncertainty_status}."
        )
    elif thermal is None:
        lines.append("열화상이 없다.")

    if grade == "A":
        lines.append("긴급 확인(A): 아크·절연·지락 중 positive 입력이 있다.")
    elif grade == "B":
        lines.append("우선 점검(B): 긴급 알람은 없고 개방회로 또는 단락 등 안전 관련 전기 이상이 있다.")
    elif grade == "C":
        lines.append("일반 점검(C): A/B 트리거가 없고 등급을 매길 최소 측정 근거가 있다.")
    else:
        lines.append("safety_grade=null. 근거 부족으로 A/B/C를 부여하지 않음. 정상으로 처리하지 않음.")

    return tuple(lines)


def evaluate_safety(snapshot: AssetSnapshot) -> SafetyAssessment:
    """Compute A/B/C or null from an asset snapshot. Never invents a grade."""

    power_loss_ratio = _usable_power_loss(snapshot)
    arc_status = _arc_status(snapshot)
    insulation_status = _channel(snapshot.insulation)
    ground_status = _channel(snapshot.ground)
    pattern = _electrical_pattern(snapshot.electrical)
    electrical_severe = pattern in SEVERE_ELECTRICAL
    electrical_degraded = pattern in DEGRADED_ELECTRICAL
    thermal_anomaly = thermal_confirmed_anomaly(snapshot.thermal)

    a_hit = arc_status == "positive" or insulation_status == "positive" or ground_status == "positive"
    # B is reserved for safety-related electrical faults (open/short circuit).
    # Shading and degradation are performance issues and must not raise B.
    b_hit = electrical_severe

    grade: Optional[SafetyGrade]
    if a_hit:
        grade = "A"
    elif b_hit:
        grade = "B"
    elif _has_minimum_evidence(snapshot):
        grade = "C"
    else:
        grade = None

    return SafetyAssessment(
        asset_id=snapshot.asset_id,
        asset_type=snapshot.asset_type,
        asset_scope=_resolve_asset_scope(snapshot),
        safety_grade=grade,
        info_gap=_collect_info_gap(snapshot, power_loss_ratio),
        rationale=_rationale(
            snapshot,
            grade,
            electrical_severe=electrical_severe,
            electrical_degraded=electrical_degraded,
            thermal_anomaly=thermal_anomaly,
        ),
        recommended_inspections=_inspections(snapshot),
        power_loss_ratio=power_loss_ratio,
    )
