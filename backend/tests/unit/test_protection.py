import re

import pytest

from app.domain.catalog import category_of
from app.domain.entities import (
    ColumnPolicy,
    Dataset,
    DetectedEntity,
    ProtectionOptions,
    ProtectionPolicy,
)
from app.domain.enums import EntityType as E
from app.domain.enums import FileFormat, ProtectionMethod
from app.domain.protection import (
    Pseudonymizer,
    generalize_age,
    generalize_city,
    generalize_date,
    generalize_salary,
    hash_value,
    mask_cnic,
    mask_phone,
    mask_text,
    protect_dataset,
)

SALT = b"s" * 32
M = ProtectionMethod


def entity(column: str, kind: E) -> DetectedEntity:
    return DetectedEntity(column, kind, category_of(kind), 0.9, 1, "x")


def dataset(**columns: list[str]) -> Dataset:
    return Dataset(tuple(columns), dict(columns), FileFormat.CSV)


def policy(*items: tuple[str, ProtectionMethod], **options: object) -> ProtectionPolicy:
    columns = tuple(ColumnPolicy(column, method) for column, method in items)
    return ProtectionPolicy(columns, ProtectionOptions(**options))  # type: ignore[arg-type]


# --- Masking ---
@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("35202-1234567-1", "35202-*******-*"),
        ("3520212345671", "35202********"),
        ("garbage", "g*****e"),
    ],
)
def test_mask_cnic(value: str, expected: str) -> None:
    assert mask_cnic(value) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("+92 301 1234567", "+92 3** *******"),
        ("03011234567", "03*********"),
        ("0301-1234567", "03**-*******"),
        ("+923011234567", "+923*********"),
        ("0092 301 1234567", "0092 3** *******"),
        ("+1 415 555 2671", "+1 *** *** ****"),
    ],
)
def test_mask_phone(value: str, expected: str) -> None:
    assert mask_phone(value) == expected


def test_mask_text_keeps_first_and_conditionally_last() -> None:
    assert mask_text("Ali") == "A**"
    assert mask_text("Lahore") == "L*****"
    assert mask_text("Ahmad Ibrahim") == "A**** ******m"
    assert mask_text("a@b.co") == "a@*.**"


# --- Hashing ---
def test_hash_is_hmac_when_salted_and_plain_sha256_otherwise() -> None:
    plain = hash_value("ali@example.com", None)
    assert re.fullmatch(r"[0-9a-f]{64}", plain)
    salted = hash_value("ali@example.com", SALT)
    assert salted != plain
    assert salted == hash_value("ali@example.com", SALT)
    assert salted != hash_value("ali@example.com", b"t" * 32)


def test_unsalted_hash_matches_known_sha256() -> None:
    assert (
        hash_value("abc", None)
        == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    )


# --- Pseudonyms ---
def test_pseudonyms_are_consistent_and_ordered() -> None:
    pseudonymizer = Pseudonymizer()
    assert pseudonymizer.assign("USER", "Ali") == "USER_001"
    assert pseudonymizer.assign("USER", "Sara") == "USER_002"
    assert pseudonymizer.assign("USER", "Ali") == "USER_001"
    assert pseudonymizer.assign("EMAIL_ADDRESS", "a@b.c") == "EMAIL_ADDRESS_001"


# --- Generalization ---
@pytest.mark.parametrize(
    ("age", "band"),
    [
        ("5", "<18"),
        ("17", "<18"),
        ("18", "18-25"),
        ("25", "18-25"),
        ("26", "26-35"),
        ("35", "26-35"),
        ("36", "36-45"),
        ("45", "36-45"),
        ("46", "46-60"),
        ("60", "46-60"),
        ("61", "60+"),
        ("99", "60+"),
        ("abc", "Unknown"),
    ],
)
def test_age_bands(age: str, band: str) -> None:
    assert generalize_age(age) == band


def test_custom_age_band_size() -> None:
    assert generalize_age("34", 10) == "30-39"


@pytest.mark.parametrize(
    ("amount", "band"),
    [
        ("50000", "50k-75k"),
        ("74999", "50k-75k"),
        ("75000", "75k-100k"),
        ("12,000", "0k-25k"),
        ("Rs. 130000", "125k-150k"),
        ("n/a", "Unknown"),
    ],
)
def test_salary_bands(amount: str, band: str) -> None:
    assert generalize_salary(amount) == band


def test_custom_salary_band_size() -> None:
    assert generalize_salary("52000", 10_000) == "50k-60k"
    assert generalize_salary("52000", 2_500) == "50k-52500"


def test_city_and_date_generalization() -> None:
    assert generalize_city("Sargodha") == "Punjab"
    assert generalize_city("Atlantis") == "Other"
    assert generalize_date("2001-04-15") == "2001"
    assert generalize_date("born in 1999 maybe") == "1999"
    assert generalize_date("n/a") == "Unknown"


# --- Dataset protection ---
def test_each_method_transforms_its_column() -> None:
    data = dataset(
        name=["Ali Khan", "Sara", "Ali Khan"],
        cnic=["35202-1234567-1", "", "35201-7654321-2"],
        phone=["+92 301 1234567", "03021234567", ""],
        email=["a@x.com", "b@x.com", "a@x.com"],
        age=["21", "30", "70"],
        note=["keep", "keep", "keep"],
    )
    entities = [
        entity("name", E.PERSON),
        entity("cnic", E.PK_CNIC),
        entity("phone", E.PK_PHONE),
        entity("email", E.EMAIL_ADDRESS),
        entity("age", E.AGE),
    ]
    result = protect_dataset(
        data,
        entities,
        policy(
            ("name", M.PSEUDONYMIZE),
            ("cnic", M.MASK),
            ("phone", M.MASK),
            ("email", M.HASH),
            ("age", M.GENERALIZE),
        ),
        SALT,
    )
    out = result.dataset
    assert out.column("name") == ["USER_001", "USER_002", "USER_001"]
    assert out.column("cnic") == ["35202-*******-*", "", "35201-*******-*"]
    assert out.column("phone") == ["+92 3** *******", "03*********", ""]
    assert out.column("email")[0] == out.column("email")[2] != out.column("email")[1]
    assert re.fullmatch(r"[0-9a-f]{64}", out.column("email")[0])
    assert out.column("age") == ["18-25", "26-35", "60+"]
    assert out.column("note") == ["keep", "keep", "keep"]
    assert data.column("name")[0] == "Ali Khan"


def test_redact_uses_option_text_and_column_override() -> None:
    data = dataset(a=["x", "", "y"], b=["x", "y", "z"])
    entities = [entity("a", E.LOCATION), entity("b", E.LOCATION)]
    custom = ProtectionPolicy(
        (ColumnPolicy("a", M.REDACT), ColumnPolicy("b", M.REDACT, {"text": "GONE"})),
        ProtectionOptions(redaction_text="HIDDEN"),
    )
    out = protect_dataset(data, entities, custom, SALT).dataset
    assert out.column("a") == ["HIDDEN", "", "HIDDEN"]
    assert out.column("b") == ["GONE", "GONE", "GONE"]


def test_generalize_without_a_rule_falls_back_to_redact() -> None:
    data = dataset(name=["Ali"])
    result = protect_dataset(data, [entity("name", E.PERSON)], policy(("name", M.GENERALIZE)), SALT)
    (applied,) = result.applied
    assert applied.fallback
    assert applied.requested_method == M.GENERALIZE
    assert applied.applied_method == M.REDACT
    assert result.dataset.column("name") == ["REDACTED"]


def test_unsalted_hash_is_flagged_and_stable_across_salts() -> None:
    data = dataset(email=["a@x.com"])
    entities = [entity("email", E.EMAIL_ADDRESS)]
    first = protect_dataset(data, entities, policy(("email", M.HASH), salted_hash=False), b"1" * 32)
    second = protect_dataset(
        data, entities, policy(("email", M.HASH), salted_hash=False), b"2" * 32
    )
    assert first.dataset.column("email") == second.dataset.column("email")
    assert first.applied[0].salted is False


def test_salted_hashes_differ_between_jobs() -> None:
    data = dataset(email=["a@x.com"])
    entities = [entity("email", E.EMAIL_ADDRESS)]
    first = protect_dataset(data, entities, policy(("email", M.HASH)), b"1" * 32)
    second = protect_dataset(data, entities, policy(("email", M.HASH)), b"2" * 32)
    assert first.dataset.column("email") != second.dataset.column("email")
    assert first.applied[0].salted is True


def test_undetected_columns_can_still_be_protected() -> None:
    data = dataset(notes=["secret", "other"])
    result = protect_dataset(data, [], policy(("notes", M.PSEUDONYMIZE)), SALT)
    assert result.dataset.column("notes") == ["VALUE_001", "VALUE_002"]
    assert result.applied[0].entity_type is None


def test_none_keeps_values_and_is_reported() -> None:
    data = dataset(department=["AI"])
    result = protect_dataset(
        data, [entity("department", E.DEPARTMENT)], policy(("department", M.NONE)), SALT
    )
    assert result.dataset.column("department") == ["AI"]
    assert result.applied[0].applied_method == M.NONE


def test_pseudonyms_are_shared_across_columns_of_one_type() -> None:
    data = dataset(first=["Ali", "Sara"], second=["Sara", "Zed"])
    entities = [entity("first", E.PERSON), entity("second", E.PERSON)]
    out = protect_dataset(
        data, entities, policy(("first", M.PSEUDONYMIZE), ("second", M.PSEUDONYMIZE)), SALT
    ).dataset
    assert out.column("first") == ["USER_001", "USER_002"]
    assert out.column("second") == ["USER_002", "USER_003"]
