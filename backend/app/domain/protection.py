from collections.abc import Callable, Sequence
from functools import partial

from app.domain.entities import (
    AppliedPolicy,
    Dataset,
    DetectedEntity,
    ProtectionPolicy,
    ProtectionResult,
)
from app.domain.enums import ProtectionMethod

Seal = Callable[[ProtectionMethod, Sequence[str]], list[str]]


# Blank cells stay blank; every other cell of the column is sealed in one batch.
def seal_filled(values: Sequence[str], seal: Callable[[Sequence[str]], list[str]]) -> list[str]:
    filled = [index for index, value in enumerate(values) if value.strip()]
    if len(filled) == len(values):
        return seal(values)
    result = list(values)
    sealed = seal([values[index] for index in filled])
    for index, value in zip(filled, sealed, strict=True):
        result[index] = value
    return result


# --- Dataset ---
def protect_dataset(
    dataset: Dataset,
    entities: Sequence[DetectedEntity],
    policy: ProtectionPolicy,
    seal: Seal,
) -> ProtectionResult:
    types = {entity.column: entity.entity_type for entity in entities}
    replacements: dict[str, list[str]] = {}
    applied: list[AppliedPolicy] = []
    for column_policy in policy.columns:
        method = column_policy.method
        if method != ProtectionMethod.NONE:
            replacements[column_policy.column] = seal_filled(
                dataset.column(column_policy.column),
                partial(seal, method),
            )
        applied.append(AppliedPolicy(column_policy.column, types.get(column_policy.column), method))
    return ProtectionResult(dataset.with_columns(replacements), tuple(applied))
