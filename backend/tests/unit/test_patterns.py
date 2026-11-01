from datetime import date

import pytest

from app.domain.patterns import (
    CNIC_RE,
    PHONE_RE,
    matches_bare_cnic,
    matches_cnic,
    matches_phone,
    parse_age,
    parse_amount,
    parse_date,
)

PHONE_MATCHES = [
    "+92 301 1234567",
    "03011234567",
    "+923011234567",
    "0301-1234567",
    "0092 301 1234567",
    "923011234567",
    "0302 7654321",
    "03031122334",
]
PHONE_MISSES = ["042-35761234", "123453011234567", "35202-1234567-10", "+92 301 123456"]


@pytest.mark.parametrize("value", PHONE_MATCHES)
def test_phone_vectors_match_whole_value(value: str) -> None:
    assert matches_phone(value)
    found = PHONE_RE.search(value)
    assert found is not None
    assert found.group(0) == value


@pytest.mark.parametrize("value", PHONE_MISSES)
def test_phone_vectors_do_not_match(value: str) -> None:
    assert PHONE_RE.search(value) is None


def test_phone_prefix_is_included_in_the_match() -> None:
    found = PHONE_RE.search("call +92 301 1234567 now")
    assert found is not None
    assert found.group(0) == "+92 301 1234567"


def test_cnic_matches_only_exact_shape() -> None:
    assert matches_cnic("35202-1234567-1")
    assert CNIC_RE.search("id 35202-1234567-1.") is not None
    assert CNIC_RE.search("35202-1234567-10") is None
    assert CNIC_RE.search("135202-1234567-1") is None
    assert not matches_cnic("3520212345671")


def test_bare_cnic_requires_exactly_thirteen_digits() -> None:
    assert matches_bare_cnic("3520212345671")
    assert not matches_bare_cnic("352021234567")
    assert not matches_bare_cnic("35202123456712")


@pytest.mark.parametrize(
    ("value", "expected"),
    [("21", 21), ("0", 0), ("120", 120), ("121", None), ("2x", None), ("", None)],
)
def test_parse_age(value: str, expected: int | None) -> None:
    assert parse_age(value) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("50000", 50000.0),
        ("50,000", 50000.0),
        ("Rs. 75,000", 75000.0),
        ("PKR 52000.50", 52000.5),
        ("$1,200", 1200.0),
        ("abc", None),
        ("1,23", None),
        ("", None),
    ],
)
def test_parse_amount(value: str, expected: float | None) -> None:
    assert parse_amount(value) == expected


def test_parse_date() -> None:
    assert parse_date("2001-04-15") == date(2001, 4, 15)
    assert parse_date("15/04/2001") == date(2001, 4, 15)
    assert parse_date("2001-04-15 10:30:00") == date(2001, 4, 15)
    assert parse_date("15 April") is None
