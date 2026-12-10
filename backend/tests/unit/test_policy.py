import pytest

from app.domain.catalog import category_of
from app.domain.entities import ColumnPolicy, DetectedEntity
from app.domain.enums import EntityType as E
from app.domain.enums import ProtectionMethod as M
from app.domain.errors import ValidationFailed
from app.domain.policy import default_method, merge_policy, suggest_policy, validate_policy


def detected(column: str, kind: E) -> DetectedEntity:
    return DetectedEntity(column, kind, category_of(kind), 0.9, 1, "x")


def test_sensitive_columns_get_fernet_by_default() -> None:
    encrypted = {kind for kind in E if default_method(kind) == M.FERNET}
    assert encrypted == set(E) - {E.DEPARTMENT, E.GENDER}
    assert default_method(E.DEPARTMENT) == M.NONE
    assert default_method(E.GENDER) == M.NONE


def test_suggested_policy_covers_detected_columns() -> None:
    suggested = suggest_policy([detected("cnic", E.PK_CNIC), detected("age", E.AGE)])
    assert [(item.column, item.method) for item in suggested] == [
        ("cnic", M.FERNET),
        ("age", M.FERNET),
    ]


def test_requested_entries_override_and_extend_the_suggestion() -> None:
    suggested = suggest_policy([detected("cnic", E.PK_CNIC), detected("age", E.AGE)])
    merged = merge_policy(
        suggested, [ColumnPolicy("cnic", M.RSA), ColumnPolicy("notes", M.VIGENERE)]
    )
    assert {item.column: item.method for item in merged} == {
        "cnic": M.RSA,
        "age": M.FERNET,
        "notes": M.VIGENERE,
    }


@pytest.mark.parametrize(
    "items",
    [
        [ColumnPolicy("missing", M.SAES)],
        [ColumnPolicy("a", M.SAES), ColumnPolicy("a", M.RSA)],
    ],
)
def test_invalid_policies_are_rejected(items: list[ColumnPolicy]) -> None:
    with pytest.raises(ValidationFailed):
        validate_policy(items, {"a", "b"})


def test_every_method_is_a_valid_choice() -> None:
    validate_policy(
        [ColumnPolicy(f"c{index}", method) for index, method in enumerate(M)],
        {f"c{index}" for index in range(len(M))},
    )
