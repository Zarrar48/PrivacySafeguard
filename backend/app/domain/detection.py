from collections.abc import Callable, Sequence
from dataclasses import dataclass
from statistics import fmean

from app.domain.catalog import sensitivity_of
from app.domain.enums import EntityType
from app.domain.gazetteer import is_known_city
from app.domain.patterns import (
    BARE_CNIC_CONFIDENCE,
    matches_bare_cnic,
    parse_age,
    parse_amount,
    parse_date,
)

HEADER_ONLY_CONFIDENCE = 0.60
HEADER_BOOST = 0.09
MAX_CONFIDENCE = 0.99
OVERRIDE_CONFIDENCE = 0.99
VALUE_ONLY_MIN_RATIO = 0.60
MIN_SPAN_COVERAGE = 0.80
VALIDATED_SCORE = 0.90
VOCABULARY_SCORE = 0.85
GENDER_VALUES = frozenset(
    {"male", "female", "m", "f", "man", "woman", "other", "non-binary", "nonbinary", "transgender"}
)

OVERLAP_PRIORITY: dict[EntityType, int] = {
    EntityType.PK_CNIC: 0,
    EntityType.PK_PHONE: 0,
    EntityType.EMAIL_ADDRESS: 1,
    EntityType.PHONE_NUMBER: 2,
    EntityType.PERSON: 3,
    EntityType.LOCATION: 4,
    EntityType.DATE_TIME: 5,
}
LANGUAGE_FREE_ENTITIES = frozenset(
    {
        EntityType.AGE,
        EntityType.SALARY,
        EntityType.DATE_OF_BIRTH,
        EntityType.CITY,
        EntityType.GENDER,
    }
)
FUZZY_ENTITIES = frozenset({EntityType.PERSON, EntityType.LOCATION, EntityType.DATE_TIME})
FUZZY_COMPATIBILITY: dict[EntityType, EntityType] = {
    EntityType.CITY: EntityType.LOCATION,
    EntityType.DATE_OF_BIRTH: EntityType.DATE_TIME,
}
_ENTITY_ORDER = {entity: index for index, entity in enumerate(EntityType)}


# --- Value objects ---
@dataclass(frozen=True, slots=True)
class SpanMatch:
    entity_type: EntityType
    start: int
    end: int
    score: float


@dataclass(frozen=True, slots=True)
class Evidence:
    entity_type: EntityType
    match_ratio: float
    mean_score: float


@dataclass(frozen=True, slots=True)
class Choice:
    entity_type: EntityType
    confidence: float
    match_ratio: float
    header_only: bool


# --- Sampling ---
def sample_values(values: Sequence[str], limit: int) -> list[str]:
    present = [value.strip() for value in values if value.strip()]
    if len(present) <= limit:
        return present
    step = len(present) / limit
    return [present[int(index * step)] for index in range(limit)]


# --- Deterministic evidence ---
def _share(sample: Sequence[str], predicate: Callable[[str], bool]) -> float:
    return sum(1 for value in sample if predicate(value)) / len(sample)


def deterministic_evidence(hints: Sequence[EntityType], sample: Sequence[str]) -> list[Evidence]:
    if not sample:
        return []
    checks: list[tuple[EntityType, bool, Callable[[str], bool], float]] = [
        (
            EntityType.AGE,
            EntityType.AGE in hints,
            lambda v: parse_age(v) is not None,
            VALIDATED_SCORE,
        ),
        (
            EntityType.SALARY,
            EntityType.SALARY in hints,
            lambda v: parse_amount(v) is not None,
            VALIDATED_SCORE,
        ),
        (
            EntityType.DATE_OF_BIRTH,
            EntityType.DATE_OF_BIRTH in hints,
            lambda v: parse_date(v) is not None,
            VALIDATED_SCORE,
        ),
        (
            EntityType.PK_CNIC,
            EntityType.PK_CNIC in hints,
            matches_bare_cnic,
            BARE_CNIC_CONFIDENCE,
        ),
        (EntityType.CITY, True, is_known_city, VOCABULARY_SCORE),
        (EntityType.GENDER, True, lambda v: v.lower() in GENDER_VALUES, VOCABULARY_SCORE),
    ]
    evidence = []
    for entity, applies, predicate, score in checks:
        ratio = _share(sample, predicate) if applies else 0.0
        if ratio > 0:
            evidence.append(Evidence(entity, ratio, score))
    return evidence


def needs_language_analysis(evidence: Sequence[Evidence]) -> bool:
    return not any(
        item.entity_type in LANGUAGE_FREE_ENTITIES and item.match_ratio >= VALUE_ONLY_MIN_RATIO
        for item in evidence
    )


# --- Language analysis evidence ---
def resolve_overlaps(matches: Sequence[SpanMatch]) -> list[SpanMatch]:
    allowed = [match for match in matches if match.entity_type in OVERLAP_PRIORITY]
    ordered = sorted(
        allowed,
        key=lambda match: (OVERLAP_PRIORITY[match.entity_type], -match.score, match.start),
    )
    kept: list[SpanMatch] = []
    for match in ordered:
        if all(match.end <= other.start or match.start >= other.end for other in kept):
            kept.append(match)
    return sorted(kept, key=lambda match: match.start)


def evidence_from_matches(
    values: Sequence[str], per_value: Sequence[Sequence[SpanMatch]]
) -> list[Evidence]:
    if not values:
        return []
    scores: dict[EntityType, list[float]] = {}
    for value, matches in zip(values, per_value, strict=True):
        best: dict[EntityType, float] = {}
        for match in resolve_overlaps(matches):
            coverage = (match.end - match.start) / max(len(value), 1)
            if coverage >= MIN_SPAN_COVERAGE:
                best[match.entity_type] = max(best.get(match.entity_type, 0.0), match.score)
        for entity, score in best.items():
            scores.setdefault(entity, []).append(score)
    return [
        Evidence(entity, len(items) / len(values), fmean(items)) for entity, items in scores.items()
    ]


# --- Choosing ---
def _rank(candidate: Choice) -> tuple[float, float, int]:
    return (
        candidate.confidence,
        sensitivity_of(candidate.entity_type),
        -_ENTITY_ORDER[candidate.entity_type],
    )


def _trusted(hints: Sequence[EntityType], evidence: Sequence[Evidence]) -> list[Evidence]:
    if not hints:
        return list(evidence)
    allowed = {*hints, *(FUZZY_COMPATIBILITY.get(hint, hint) for hint in hints)}
    return [
        item
        for item in evidence
        if item.entity_type not in FUZZY_ENTITIES or item.entity_type in allowed
    ]


def choose_entity(hints: Sequence[EntityType], evidence: Sequence[Evidence]) -> Choice | None:
    candidates: list[Choice] = []
    supported: set[EntityType] = set()
    for item in _trusted(hints, evidence):
        if item.match_ratio < VALUE_ONLY_MIN_RATIO:
            continue
        base = item.match_ratio * item.mean_score
        boosted = min(MAX_CONFIDENCE, base + HEADER_BOOST) if item.entity_type in hints else base
        supported.add(item.entity_type)
        candidates.append(
            Choice(item.entity_type, round(boosted, 2), item.match_ratio, header_only=False)
        )
    header_only = [hint for hint in hints if hint not in supported]
    if header_only:
        candidates.append(Choice(header_only[0], HEADER_ONLY_CONFIDENCE, 1.0, header_only=True))
    return max(candidates, key=_rank, default=None)
