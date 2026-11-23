"""Model-independent DTOs for safety evaluation.

These types are the only image-model surface the safety package accepts.
They must not import torch, timm, or SolarOpsPredictor.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Optional, Tuple

AssetType = Literal["panel", "string", "circuit"]
SafetyGrade = Literal["A", "B", "C"]
Provenance = Literal["measured", "lab_label", "virtual_bind", "simulated"]
ChannelStatus = Literal["positive", "negative", "not_measured", "unknown"]
UncertaintyStatus = Literal["single", "top2", "uncertain"]
ElectricalPattern = Literal[
    "not_measured",
    "unknown",
    "normal",
    "open_circuit",
    "short_circuit",
    "shading",
    "degradation",
]


@dataclass(frozen=True)
class ThermalPrediction:
    """Common adapter output. Swin, DINOv3, or ConvNeXt must map into this."""

    predicted_class: str
    candidate_set: Tuple[str, ...]
    uncertainty_status: UncertaintyStatus
    model_name: str
    model_version: str
    top1_prob: Optional[float]
    message: str
    provenance: Provenance = "measured"


@dataclass(frozen=True)
class ElectricalObservation:
    pattern: ElectricalPattern
    provenance: Provenance
    source_row: Optional[int] = None
    current_a: Optional[float] = None
    voltage_v: Optional[float] = None
    irradiance: Optional[float] = None
    temperature_c: Optional[float] = None
    power_w: Optional[float] = None
    current_clipped: bool = False
    negative_power: bool = False
    label_text: Optional[str] = None


@dataclass(frozen=True)
class ArcObservation:
    status: ChannelStatus
    provenance: Provenance
    window_id: Optional[str] = None
    source_row: Optional[int] = None
    group: Optional[str] = None
    target: Optional[float] = None
    scope: AssetType = "circuit"


@dataclass(frozen=True)
class ChannelObservation:
    status: ChannelStatus
    provenance: Provenance


@dataclass(frozen=True)
class RelatedAsset:
    asset_id: str
    relation: str
    provenance: Provenance


@dataclass(frozen=True)
class AssetSnapshot:
    """One evaluation unit. Safety logic reads only this snapshot."""

    asset_id: str
    asset_type: AssetType
    related_assets: Tuple[RelatedAsset, ...] = ()
    thermal: Optional[ThermalPrediction] = None
    electrical: Optional[ElectricalObservation] = None
    arc: Optional[ArcObservation] = None
    insulation: Optional[ChannelObservation] = None
    ground: Optional[ChannelObservation] = None
    power_loss_ratio: Optional[float] = None
    power_loss_method: Optional[str] = None
    power_loss_provenance: Optional[Provenance] = None
    binding_provenance: Provenance = "measured"


@dataclass(frozen=True)
class RecommendedInspection:
    target_asset_id: str
    asset_type: AssetType
    method: str
    reason: str


@dataclass(frozen=True)
class SafetyAssessment:
    asset_id: str
    asset_type: AssetType
    asset_scope: AssetType
    safety_grade: Optional[SafetyGrade]
    info_gap: Tuple[str, ...]
    rationale: Tuple[str, ...]
    recommended_inspections: Tuple[RecommendedInspection, ...]
    power_loss_ratio: Optional[float]


@dataclass(frozen=True)
class RankedItem:
    assessment: SafetyAssessment
    scenario_id: Optional[str]
    queue: Literal["inspection", "needs_review"]


@dataclass(frozen=True)
class RankedWorklist:
    ranked: Tuple[RankedItem, ...]
    needs_review: Tuple[RankedItem, ...]
    policy: str
