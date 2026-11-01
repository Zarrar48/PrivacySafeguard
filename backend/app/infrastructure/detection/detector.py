from collections.abc import Mapping, Sequence
from typing import Protocol

from app.domain.catalog import category_of
from app.domain.detection import (
    OVERRIDE_CONFIDENCE,
    Evidence,
    SpanMatch,
    choose_entity,
    deterministic_evidence,
    evidence_from_matches,
    needs_language_analysis,
    sample_values,
)
from app.domain.entities import Dataset, DetectedEntity
from app.domain.enums import EntityType
from app.domain.headers import hints_for
from app.domain.profiling import non_empty
from app.domain.samples import masked_sample

NLP_UNIQUE_LIMIT = 150
NLP_MAX_CHARS = 300


class ValueAnalyzer(Protocol):
    def analyze(self, values: Sequence[str]) -> list[list[SpanMatch]]: ...


class HybridEntityDetector:
    def __init__(self, analyzer: ValueAnalyzer, sample_size: int) -> None:
        self._analyzer = analyzer
        self._sample_size = sample_size

    # --- Dataset ---
    def detect(
        self, dataset: Dataset, overrides: Mapping[str, EntityType | None]
    ) -> tuple[DetectedEntity, ...]:
        found = []
        for name in dataset.columns:
            values = dataset.column(name)
            if name in overrides:
                entity = self._overridden(name, values, overrides[name])
            else:
                entity = self._detect_column(name, values)
            if entity is not None:
                found.append(entity)
        return tuple(found)

    # --- Column ---
    def _detect_column(self, name: str, values: list[str]) -> DetectedEntity | None:
        present = non_empty(values)
        if not present:
            return None
        hints = hints_for(name)
        sample = sample_values(values, self._sample_size)
        evidence = deterministic_evidence(hints, sample)
        if needs_language_analysis(evidence):
            evidence = [*evidence, *self._language_evidence(sample)]
        choice = choose_entity(hints, evidence)
        if choice is None:
            return None
        occurrences = (
            len(present)
            if choice.header_only
            else min(len(present), round(choice.match_ratio * len(present)))
        )
        return DetectedEntity(
            column=name,
            entity_type=choice.entity_type,
            category=category_of(choice.entity_type),
            confidence=choice.confidence,
            occurrence_count=occurrences,
            masked_sample=masked_sample(present[0]),
        )

    @staticmethod
    def _overridden(
        name: str, values: list[str], entity: EntityType | None
    ) -> DetectedEntity | None:
        present = non_empty(values)
        if entity is None or not present:
            return None
        return DetectedEntity(
            column=name,
            entity_type=entity,
            category=category_of(entity),
            confidence=OVERRIDE_CONFIDENCE,
            occurrence_count=len(present),
            masked_sample=masked_sample(present[0]),
        )

    def _language_evidence(self, sample: list[str]) -> list[Evidence]:
        trimmed = [value[:NLP_MAX_CHARS] for value in sample]
        unique = list(dict.fromkeys(trimmed))[:NLP_UNIQUE_LIMIT]
        results = dict(zip(unique, self._analyzer.analyze(unique), strict=True))
        analyzed = [value for value in trimmed if value in results]
        return evidence_from_matches(analyzed, [results[value] for value in analyzed])
