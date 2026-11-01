from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field

from app.domain.entities import (
    ColumnPolicy,
    Dataset,
    DetectedEntity,
    ProtectionOptions,
    ProtectionPolicy,
    ProtectionResult,
    RiskAssessment,
    UploadedFile,
)
from app.domain.enums import EntityType
from app.domain.errors import ValidationFailed
from app.domain.policy import merge_policy, suggest_policy, validate_options, validate_policy
from app.domain.ports import EntityDetector
from app.domain.protection import protect_dataset
from app.domain.risk import assess_risk, treatments_from
from app.services.loader import DatasetLoader


@dataclass(frozen=True, slots=True)
class ProtectionRequest:
    sheet: str | None = None
    overrides: Mapping[str, EntityType | None] = field(default_factory=dict)
    policy: Sequence[ColumnPolicy] | None = None
    options: ProtectionOptions = field(default_factory=ProtectionOptions)


@dataclass(frozen=True, slots=True)
class AnalyzedDataset:
    meta: UploadedFile
    dataset: Dataset
    entities: tuple[DetectedEntity, ...]
    risk_before: RiskAssessment


@dataclass(frozen=True, slots=True)
class ProtectedOutcome:
    result: ProtectionResult
    policy: ProtectionPolicy
    risk_after: RiskAssessment


class ProtectionWorkflow:
    def __init__(self, loader: DatasetLoader, detector: EntityDetector) -> None:
        self._loader = loader
        self._detector = detector

    # --- Analysis ---
    def analyze(
        self, file_id: str, sheet: str | None, overrides: Mapping[str, EntityType | None]
    ) -> AnalyzedDataset:
        meta, read = self._loader.load(file_id, sheet)
        dataset = read.dataset
        if any(column not in dataset.columns for column in overrides):
            raise ValidationFailed
        entities = self._detector.detect(dataset, overrides)
        return AnalyzedDataset(meta, dataset, entities, assess_risk(dataset, entities))

    # --- Protection ---
    def protect(
        self, analyzed: AnalyzedDataset, request: ProtectionRequest, salt: bytes
    ) -> ProtectedOutcome:
        validate_options(request.options)
        requested = tuple(request.policy or ())
        validate_policy(requested, analyzed.dataset.columns)
        columns = merge_policy(suggest_policy(analyzed.entities), requested)
        policy = ProtectionPolicy(columns, request.options)
        result = protect_dataset(analyzed.dataset, analyzed.entities, policy, salt)
        risk_after = assess_risk(result.dataset, analyzed.entities, treatments_from(result.applied))
        return ProtectedOutcome(result, policy, risk_after)
