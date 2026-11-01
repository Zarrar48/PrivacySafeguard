import hashlib
import hmac
import re
from collections.abc import Callable, Mapping, Sequence

from app.domain.catalog import PHONE_ENTITIES
from app.domain.entities import (
    AppliedPolicy,
    Dataset,
    DetectedEntity,
    ProtectionOptions,
    ProtectionPolicy,
    ProtectionResult,
)
from app.domain.enums import EntityType, ProtectionMethod
from app.domain.gazetteer import province_of
from app.domain.patterns import parse_age, parse_amount, parse_date

MASK_CHAR = "*"
UNKNOWN = "Unknown"
DEFAULT_SALARY_BAND = 25_000
AGE_BANDS: tuple[tuple[int, str], ...] = (
    (17, "<18"),
    (25, "18-25"),
    (35, "26-35"),
    (45, "36-45"),
    (60, "46-60"),
)
OLDEST_BAND = "60+"
GENERALIZABLE = frozenset(
    {
        EntityType.AGE,
        EntityType.SALARY,
        EntityType.CITY,
        EntityType.DATE_OF_BIRTH,
        EntityType.DATE_TIME,
    }
)
GENERIC_LABEL = "VALUE"
PERSON_LABEL = "USER"

_CNIC_PARTS = re.compile(r"^(\d{5})-\d{7}-\d$")
_BARE_CNIC = re.compile(r"^(\d{5})\d{8}$")
_PHONE_PARTS = re.compile(r"^((?:(?:\+|00)?92[\s-]?|0)?)3(\d{2}[\s-]?\d{7})$")
_YEAR = re.compile(r"(?<!\d)((?:19|20)\d{2})(?!\d)")

Transform = Callable[[str], str]


# --- Masking ---
def _mask_digits(text: str) -> str:
    return "".join(MASK_CHAR if character.isdigit() else character for character in text)


def mask_cnic(value: str) -> str:
    text = value.strip()
    dashed = _CNIC_PARTS.match(text)
    if dashed:
        return f"{dashed.group(1)}-{MASK_CHAR * 7}-{MASK_CHAR}"
    bare = _BARE_CNIC.match(text)
    if bare:
        return f"{bare.group(1)}{MASK_CHAR * 8}"
    return mask_text(text)


def mask_phone(value: str) -> str:
    text = value.strip()
    parts = _PHONE_PARTS.match(text)
    if parts:
        return f"{parts.group(1)}3{_mask_digits(parts.group(2))}"
    kept = 0
    characters = []
    for character in text:
        if character.isdigit():
            kept += 1
            characters.append(character if kept <= 1 else MASK_CHAR)
        else:
            characters.append(character)
    return "".join(characters)


def mask_text(value: str) -> str:
    text = value.strip()
    keep_last = len(text) > 6
    last_alnum = max((i for i, c in enumerate(text) if c.isalnum()), default=-1)
    first_alnum = next((i for i, c in enumerate(text) if c.isalnum()), -1)
    characters = []
    for index, character in enumerate(text):
        keep = index == first_alnum or (keep_last and index == last_alnum)
        characters.append(character if keep or not character.isalnum() else MASK_CHAR)
    return "".join(characters)


def mask_value(value: str, entity_type: EntityType | None) -> str:
    if entity_type == EntityType.PK_CNIC:
        return mask_cnic(value)
    if entity_type in PHONE_ENTITIES:
        return mask_phone(value)
    return mask_text(value)


# --- Hashing ---
def hash_value(value: str, salt: bytes | None) -> str:
    data = value.encode("utf-8")
    if salt is None:
        return hashlib.sha256(data).hexdigest()
    return hmac.new(salt, data, hashlib.sha256).hexdigest()


# --- Pseudonyms ---
class Pseudonymizer:
    def __init__(self) -> None:
        self._assigned: dict[str, dict[str, int]] = {}

    def assign(self, label: str, value: str) -> str:
        table = self._assigned.setdefault(label, {})
        number = table.setdefault(value, len(table) + 1)
        return f"{label}_{number:03d}"


def pseudonym_label(entity_type: EntityType | None) -> str:
    if entity_type is None:
        return GENERIC_LABEL
    return PERSON_LABEL if entity_type == EntityType.PERSON else entity_type.value


# --- Generalization ---
def generalize_age(value: str, band_size: int | None = None) -> str:
    age = parse_age(value)
    if age is None:
        return UNKNOWN
    if band_size:
        low = (age // band_size) * band_size
        return f"{low}-{low + band_size - 1}"
    for upper, label in AGE_BANDS:
        if age <= upper:
            return label
    return OLDEST_BAND


def _thousands(amount: int) -> str:
    return f"{amount // 1000}k" if amount % 1000 == 0 else str(amount)


def generalize_salary(value: str, band_size: int | None = None) -> str:
    amount = parse_amount(value)
    if amount is None:
        return UNKNOWN
    size = band_size or DEFAULT_SALARY_BAND
    low = int(amount // size) * size
    return f"{_thousands(low)}-{_thousands(low + size)}"


def generalize_city(value: str) -> str:
    return province_of(value)


def generalize_date(value: str) -> str:
    parsed = parse_date(value)
    if parsed is not None:
        return str(parsed.year)
    found = _YEAR.search(value)
    return found.group(1) if found else UNKNOWN


def generalize_value(value: str, entity_type: EntityType, band_size: int | None) -> str:
    if entity_type == EntityType.AGE:
        return generalize_age(value, band_size)
    if entity_type == EntityType.SALARY:
        return generalize_salary(value, band_size)
    if entity_type == EntityType.CITY:
        return generalize_city(value)
    return generalize_date(value)


# --- Dataset ---
def resolve_method(
    requested: ProtectionMethod, entity_type: EntityType | None
) -> tuple[ProtectionMethod, bool]:
    if requested == ProtectionMethod.GENERALIZE and entity_type not in GENERALIZABLE:
        return ProtectionMethod.REDACT, True
    return requested, False


def _band_size(params: Mapping[str, str]) -> int | None:
    raw = params.get("band_size")
    return int(raw) if raw else None


def build_transform(
    method: ProtectionMethod,
    entity_type: EntityType | None,
    params: Mapping[str, str],
    options: ProtectionOptions,
    salt: bytes,
    pseudonymizer: Pseudonymizer,
) -> Transform:
    if method == ProtectionMethod.MASK:
        return lambda value: mask_value(value, entity_type)
    if method == ProtectionMethod.REDACT:
        text = params.get("text") or options.redaction_text
        return lambda _: text
    if method == ProtectionMethod.PSEUDONYMIZE:
        label = pseudonym_label(entity_type)
        return lambda value: pseudonymizer.assign(label, value)
    if method == ProtectionMethod.HASH:
        key = salt if options.salted_hash else None
        return lambda value: hash_value(value, key)
    if method == ProtectionMethod.GENERALIZE and entity_type is not None:
        size = _band_size(params)
        return lambda value: generalize_value(value, entity_type, size)
    return lambda value: value


def protect_dataset(
    dataset: Dataset,
    entities: Sequence[DetectedEntity],
    policy: ProtectionPolicy,
    salt: bytes,
) -> ProtectionResult:
    types = {entity.column: entity.entity_type for entity in entities}
    pseudonymizer = Pseudonymizer()
    replacements: dict[str, list[str]] = {}
    applied: list[AppliedPolicy] = []
    for column_policy in policy.columns:
        entity_type = types.get(column_policy.column)
        method, fallback = resolve_method(column_policy.method, entity_type)
        transform = build_transform(
            method, entity_type, column_policy.params, policy.options, salt, pseudonymizer
        )
        values = dataset.column(column_policy.column)
        replacements[column_policy.column] = [transform(v) if v.strip() else v for v in values]
        applied.append(
            AppliedPolicy(
                column=column_policy.column,
                entity_type=entity_type,
                requested_method=column_policy.method,
                applied_method=method,
                params=dict(column_policy.params),
                fallback=fallback,
                salted=policy.options.salted_hash if method == ProtectionMethod.HASH else None,
            )
        )
    return ProtectionResult(dataset.with_columns(replacements), tuple(applied))
