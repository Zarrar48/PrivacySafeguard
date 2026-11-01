from collections.abc import Collection, Sequence

from app.domain.entities import ColumnPolicy, DetectedEntity, ProtectionOptions
from app.domain.enums import EntityType, ProtectionMethod
from app.domain.errors import ValidationFailed

DEFAULT_METHOD: dict[EntityType, ProtectionMethod] = {
    EntityType.PK_CNIC: ProtectionMethod.MASK,
    EntityType.PERSON: ProtectionMethod.PSEUDONYMIZE,
    EntityType.PHONE_NUMBER: ProtectionMethod.MASK,
    EntityType.PK_PHONE: ProtectionMethod.MASK,
    EntityType.EMAIL_ADDRESS: ProtectionMethod.HASH,
    EntityType.AGE: ProtectionMethod.GENERALIZE,
    EntityType.CITY: ProtectionMethod.GENERALIZE,
    EntityType.SALARY: ProtectionMethod.GENERALIZE,
    EntityType.DATE_OF_BIRTH: ProtectionMethod.GENERALIZE,
    EntityType.DATE_TIME: ProtectionMethod.GENERALIZE,
    EntityType.LOCATION: ProtectionMethod.REDACT,
    EntityType.SENSITIVE_ATTRIBUTE: ProtectionMethod.REDACT,
    EntityType.DEPARTMENT: ProtectionMethod.NONE,
    EntityType.GENDER: ProtectionMethod.NONE,
}

MAX_REDACTION_TEXT = 40
MAX_BAND_SIZE = 1_000_000


# --- Suggested policy ---
def suggest_policy(entities: Sequence[DetectedEntity]) -> tuple[ColumnPolicy, ...]:
    return tuple(
        ColumnPolicy(entity.column, DEFAULT_METHOD[entity.entity_type]) for entity in entities
    )


def merge_policy(
    suggested: Sequence[ColumnPolicy], requested: Sequence[ColumnPolicy]
) -> tuple[ColumnPolicy, ...]:
    chosen = {item.column: item for item in suggested}
    chosen.update({item.column: item for item in requested})
    return tuple(chosen.values())


# --- Validation ---
def _valid_text(text: str) -> bool:
    return 0 < len(text) <= MAX_REDACTION_TEXT and text.isprintable()


def _valid_params(item: ColumnPolicy) -> bool:
    params = dict(item.params)
    if not params:
        return True
    if item.method == ProtectionMethod.REDACT:
        return set(params) == {"text"} and _valid_text(params["text"])
    if item.method == ProtectionMethod.GENERALIZE:
        size = params.get("band_size", "")
        return set(params) == {"band_size"} and size.isdigit() and 0 < int(size) <= MAX_BAND_SIZE
    return False


def validate_options(options: ProtectionOptions) -> None:
    if not _valid_text(options.redaction_text):
        raise ValidationFailed


def validate_policy(items: Sequence[ColumnPolicy], known_columns: Collection[str]) -> None:
    seen: set[str] = set()
    for item in items:
        if item.column not in known_columns or item.column in seen or not _valid_params(item):
            raise ValidationFailed
        seen.add(item.column)
