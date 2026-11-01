import pytest

from app.domain.enums import EntityType
from app.domain.headers import header_tokens, hints_for


@pytest.mark.parametrize(
    ("header", "expected"),
    [
        ("name", EntityType.PERSON),
        ("Full Name", EntityType.PERSON),
        ("fullName", EntityType.PERSON),
        ("employee", EntityType.PERSON),
        ("CNIC", EntityType.PK_CNIC),
        ("national_id", EntityType.PK_CNIC),
        ("id-card", EntityType.PK_CNIC),
        ("Mobile No", EntityType.PK_PHONE),
        ("whatsapp", EntityType.PK_PHONE),
        ("e_mail", EntityType.EMAIL_ADDRESS),
        ("Email Address", EntityType.EMAIL_ADDRESS),
        ("age", EntityType.AGE),
        ("date_of_birth", EntityType.DATE_OF_BIRTH),
        ("DOB", EntityType.DATE_OF_BIRTH),
        ("birthDate", EntityType.DATE_OF_BIRTH),
        ("city", EntityType.CITY),
        ("District", EntityType.CITY),
        ("home address", EntityType.LOCATION),
        ("salary", EntityType.SALARY),
        ("monthly_income", EntityType.SALARY),
        ("dept", EntityType.DEPARTMENT),
        ("Faculty", EntityType.DEPARTMENT),
        ("sex", EntityType.GENDER),
        ("diagnosis", EntityType.SENSITIVE_ATTRIBUTE),
        ("account_status", EntityType.SENSITIVE_ATTRIBUTE),
    ],
)
def test_primary_hint(header: str, expected: EntityType) -> None:
    assert hints_for(header)[0] == expected


@pytest.mark.parametrize("header", ["id", "payment", "score", "grade", "notes", "x1", ""])
def test_no_hint_for_unrelated_headers(header: str) -> None:
    assert hints_for(header) == ()


def test_specific_hints_outrank_generic_name() -> None:
    assert hints_for("department_name") == (EntityType.DEPARTMENT, EntityType.PERSON)
    assert hints_for("email_address")[0] == EntityType.EMAIL_ADDRESS


def test_tokens_split_camel_case_and_separators() -> None:
    assert header_tokens("fullName") == ("full", "name")
    assert header_tokens("Date-Of_Birth") == ("date", "of", "birth")
    assert header_tokens("  ") == ()
