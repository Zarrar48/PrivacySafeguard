from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from app.domain.catalog import sensitivity_of
from app.domain.entities import (
    AppliedPolicy,
    ColumnRisk,
    Dataset,
    DetectedEntity,
    RiskAssessment,
    RiskDriver,
)
from app.domain.enums import ProtectionMethod, RiskLevel
from app.domain.profiling import non_empty

EXPOSURE: dict[ProtectionMethod, float] = {
    ProtectionMethod.NONE: 1.00,
    ProtectionMethod.GENERALIZE: 0.40,
    ProtectionMethod.MASK: 0.30,
    ProtectionMethod.PSEUDONYMIZE: 0.15,
    ProtectionMethod.REDACT: 0.00,
}
SALTED_HASH_EXPOSURE = 0.10
UNSALTED_HASH_EXPOSURE = 0.30
PEAK_WEIGHT = 0.7
SPREAD_WEIGHT = 0.3
DRIVER_COUNT = 3
LEVEL_CEILINGS: tuple[tuple[int, RiskLevel], ...] = (
    (25, RiskLevel.LOW),
    (50, RiskLevel.MEDIUM),
    (75, RiskLevel.HIGH),
)


@dataclass(frozen=True, slots=True)
class Treatment:
    method: ProtectionMethod = ProtectionMethod.NONE
    salted: bool = True


# --- Factors ---
def exposure_of(treatment: Treatment) -> float:
    if treatment.method == ProtectionMethod.HASH:
        return SALTED_HASH_EXPOSURE if treatment.salted else UNSALTED_HASH_EXPOSURE
    return EXPOSURE[treatment.method]


def level_for(score: int) -> RiskLevel:
    for ceiling, level in LEVEL_CEILINGS:
        if score <= ceiling:
            return level
    return RiskLevel.CRITICAL


def treatments_from(applied: Sequence[AppliedPolicy]) -> dict[str, Treatment]:
    return {
        item.column: Treatment(item.applied_method, item.salted is not False) for item in applied
    }


# --- Assessment ---
def column_risk(values: Sequence[str], entity: DetectedEntity, treatment: Treatment) -> ColumnRisk:
    present = non_empty(list(values))
    sensitivity = sensitivity_of(entity.entity_type)
    if not present:
        return ColumnRisk(
            entity.column, entity.entity_type, sensitivity, 0.0, entity.confidence, 0.0, 0.0
        )
    filled_share = len(present) / len(values)
    exposure = exposure_of(treatment) * filled_share
    uniqueness = len(set(present)) / len(present)
    score = sensitivity * exposure * entity.confidence * uniqueness
    return ColumnRisk(
        entity.column,
        entity.entity_type,
        sensitivity,
        exposure,
        entity.confidence,
        uniqueness,
        score,
    )


def assess_risk(
    dataset: Dataset,
    entities: Sequence[DetectedEntity],
    treatments: Mapping[str, Treatment] | None = None,
) -> RiskAssessment:
    treatments = treatments or {}
    columns = tuple(
        column_risk(
            dataset.column(entity.column), entity, treatments.get(entity.column, Treatment())
        )
        for entity in entities
    )
    if not columns:
        return RiskAssessment(0, RiskLevel.LOW, (), ())
    ranked = sorted(columns, key=lambda item: item.score, reverse=True)
    top = ranked[:DRIVER_COUNT]
    peak = ranked[0].score
    spread = sum(item.score for item in top) / len(top)
    score = max(0, min(100, round(100 * (PEAK_WEIGHT * peak + SPREAD_WEIGHT * spread))))
    drivers = tuple(
        RiskDriver(item.column, item.entity_type, round(100 * item.score))
        for item in top
        if item.score > 0
    )
    return RiskAssessment(score, level_for(score), columns, drivers)
