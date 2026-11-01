import pytest

from app.domain.catalog import category_of
from app.domain.entities import ColumnPolicy, DetectedEntity, ProtectionOptions
from app.domain.enums import EntityType as E
from app.domain.enums import ProtectionMethod as M
from app.domain.errors import ValidationFailed
from app.domain.policy import (
    DEFAULT_METHOD,
    merge_policy,
    suggest_policy,
    validate_options,
    validate_policy,
)


def detected(column: str, kind: E) -> DetectedEntity:
    return DetectedEntity(column, kind, category_of(kind), 0.9, 1, "x")


def test_default_policy_follows_the_brief() -> None:
    assert DEFAULT_METHOD[E.PK_CNIC] == M.MASK
    assert DEFAULT_METHOD[E.PERSON] == M.PSEUDONYMIZE
    assert DEFAULT_METHOD[E.PHONE_NUMBER] == M.MASK
    assert DEFAULT_METHOD[E.PK_PHONE] == M.MASK
    assert DEFAULT_METHOD[E.EMAIL_ADDRESS] == M.HASH
    assert {DEFAULT_METHOD[kind] for kind in (E.AGE, E.CITY, E.SALARY)} == {M.GENERALIZE}
    assert DEFAULT_METHOD[E.DATE_OF_BIRTH] == M.GENERALIZE
    assert DEFAULT_METHOD[E.LOCATION] == M.REDACT
    assert DEFAULT_METHOD[E.SENSITIVE_ATTRIBUTE] == M.REDACT
    assert DEFAULT_METHOD[E.DEPARTMENT] == M.NONE
    assert DEFAULT_METHOD[E.GENDER] == M.NONE


def test_every_entity_type_has_a_default() -> None:
    assert set(DEFAULT_METHOD) == set(E)


def test_suggested_policy_covers_detected_columns() -> None:
    suggested = suggest_policy([detected("cnic", E.PK_CNIC), detected("age", E.AGE)])
    assert [(item.column, item.method) for item in suggested] == [
        ("cnic", M.MASK),
        ("age", M.GENERALIZE),
    ]


def test_requested_entries_override_and_extend_the_suggestion() -> None:
    suggested = suggest_policy([detected("cnic", E.PK_CNIC), detected("age", E.AGE)])
    merged = merge_policy(
        suggested, [ColumnPolicy("cnic", M.REDACT), ColumnPolicy("notes", M.HASH)]
    )
    assert {item.column: item.method for item in merged} == {
        "cnic": M.REDACT,
        "age": M.GENERALIZE,
        "notes": M.HASH,
    }


@pytest.mark.parametrize(
    "items",
    [
        [ColumnPolicy("missing", M.MASK)],
        [ColumnPolicy("a", M.MASK), ColumnPolicy("a", M.HASH)],
        [ColumnPolicy("a", M.MASK, {"text": "x"})],
        [ColumnPolicy("a", M.REDACT, {"text": ""})],
        [ColumnPolicy("a", M.REDACT, {"text": "x" * 41})],
        [ColumnPolicy("a", M.REDACT, {"text": "bad\x00"})],
        [ColumnPolicy("a", M.GENERALIZE, {"band_size": "0"})],
        [ColumnPolicy("a", M.GENERALIZE, {"band_size": "abc"})],
        [ColumnPolicy("a", M.GENERALIZE, {"band_size": "5", "extra": "1"})],
    ],
)
def test_invalid_policies_are_rejected(items: list[ColumnPolicy]) -> None:
    with pytest.raises(ValidationFailed):
        validate_policy(items, {"a", "b"})


def test_valid_params_pass() -> None:
    validate_policy(
        [
            ColumnPolicy("a", M.REDACT, {"text": "[removed]"}),
            ColumnPolicy("b", M.GENERALIZE, {"band_size": "10"}),
        ],
        {"a", "b"},
    )


def test_redaction_option_text_is_validated() -> None:
    validate_options(ProtectionOptions(redaction_text="REMOVED"))
    with pytest.raises(ValidationFailed):
        validate_options(ProtectionOptions(redaction_text=""))
