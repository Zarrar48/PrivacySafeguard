from collections.abc import Collection, Sequence

from app.domain.entities import ColumnPolicy, DetectedEntity
from app.domain.enums import EntityType, ProtectionMethod
from app.domain.errors import ValidationFailed

KEPT_TYPES = frozenset({EntityType.DEPARTMENT, EntityType.GENDER})


# --- Suggested policy ---
def default_method(entity_type: EntityType) -> ProtectionMethod:
    return ProtectionMethod.NONE if entity_type in KEPT_TYPES else ProtectionMethod.FERNET


def suggest_policy(entities: Sequence[DetectedEntity]) -> tuple[ColumnPolicy, ...]:
    return tuple(
        ColumnPolicy(entity.column, default_method(entity.entity_type)) for entity in entities
    )


def merge_policy(
    suggested: Sequence[ColumnPolicy], requested: Sequence[ColumnPolicy]
) -> tuple[ColumnPolicy, ...]:
    chosen = {item.column: item for item in suggested}
    chosen.update({item.column: item for item in requested})
    return tuple(chosen.values())


# --- Validation ---
def validate_policy(items: Sequence[ColumnPolicy], known_columns: Collection[str]) -> None:
    seen: set[str] = set()
    for item in items:
        if item.column not in known_columns or item.column in seen:
            raise ValidationFailed
        seen.add(item.column)
