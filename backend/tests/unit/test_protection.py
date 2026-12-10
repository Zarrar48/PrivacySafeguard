from collections.abc import Sequence

from app.domain.catalog import category_of
from app.domain.entities import (
    ColumnPolicy,
    Dataset,
    DetectedEntity,
    ProtectionPolicy,
)
from app.domain.enums import EntityType as E
from app.domain.enums import FileFormat
from app.domain.enums import ProtectionMethod as M
from app.domain.protection import protect_dataset


def seal(method: M, values: Sequence[str]) -> list[str]:
    return [f"{method.value}({value})" for value in values]


def detected(column: str, kind: E) -> DetectedEntity:
    return DetectedEntity(column, kind, category_of(kind), 0.9, 1, "x")


def sample() -> Dataset:
    return Dataset(
        ("name", "cnic", "department"),
        {
            "name": ["Ayesha Khan", "", "Bilal Ahmed"],
            "cnic": ["35202-1234567-1", "42101-7654321-3", " "],
            "department": ["Finance", "HR", "IT"],
        },
        FileFormat.CSV,
    )


def test_each_column_is_sealed_with_its_own_cipher() -> None:
    policy = ProtectionPolicy(
        (
            ColumnPolicy("name", M.VIGENERE),
            ColumnPolicy("cnic", M.RSA),
            ColumnPolicy("department", M.NONE),
        )
    )
    entities = [detected("name", E.PERSON), detected("cnic", E.PK_CNIC)]
    result = protect_dataset(sample(), entities, policy, seal)
    assert result.dataset.column("name") == ["vigenere(Ayesha Khan)", "", "vigenere(Bilal Ahmed)"]
    assert result.dataset.column("cnic") == [
        "rsa(35202-1234567-1)",
        "rsa(42101-7654321-3)",
        " ",
    ]
    assert result.dataset.column("department") == ["Finance", "HR", "IT"]
    assert result.encrypted_columns == ("name", "cnic")
    assert [(item.column, item.entity_type, item.method) for item in result.applied] == [
        ("name", E.PERSON, M.VIGENERE),
        ("cnic", E.PK_CNIC, M.RSA),
        ("department", None, M.NONE),
    ]


def test_columns_without_a_policy_are_untouched() -> None:
    result = protect_dataset(sample(), [], ProtectionPolicy(()), seal)
    assert result.dataset.column("name") == sample().column("name")
    assert result.encrypted_columns == ()


def test_every_cipher_method_is_passed_to_the_sealer() -> None:
    seen: list[M] = []

    def record(method: M, value: str) -> str:
        seen.append(method)
        return value

    methods = [M.FERNET, M.RSA, M.SAES]
    policy = ProtectionPolicy(
        tuple(
            ColumnPolicy(column, method)
            for column, method in zip(("name", "cnic", "department"), methods, strict=True)
        )
    )
    protect_dataset(sample(), [], policy, record)
    assert set(seen) == set(methods)
