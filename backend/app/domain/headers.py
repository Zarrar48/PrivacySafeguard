import re

from app.domain.enums import EntityType

_CAMEL_BOUNDARY = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")
_SEPARATORS = re.compile(r"[^a-z0-9]+")

# Ordered by specificity; generic person-name hints come last.
HEADER_HINTS: tuple[tuple[EntityType, tuple[tuple[str, ...], ...]], ...] = (
    (EntityType.PK_CNIC, (("cnic",), ("nic",), ("national", "id"), ("id", "card"))),
    (EntityType.EMAIL_ADDRESS, (("email",), ("e", "mail"), ("mail",))),
    (
        EntityType.PK_PHONE,
        (("phone",), ("mobile",), ("cell",), ("contact",), ("whatsapp",), ("tel",)),
    ),
    (
        EntityType.DATE_OF_BIRTH,
        (("dob",), ("birth",), ("birthday",), ("birthdate",), ("date", "of", "birth")),
    ),
    (EntityType.AGE, (("age",),)),
    (EntityType.SALARY, (("salary",), ("pay",), ("income",), ("wage",), ("stipend",))),
    (EntityType.CITY, (("city",), ("town",), ("district",))),
    (EntityType.LOCATION, (("address",), ("location",))),
    (EntityType.DEPARTMENT, (("department",), ("dept",), ("faculty",))),
    (EntityType.GENDER, (("gender",), ("sex",))),
    (
        EntityType.SENSITIVE_ATTRIBUTE,
        (("disease",), ("diagnosis",), ("condition",), ("account", "status")),
    ),
    (
        EntityType.PERSON,
        (("name",), ("full", "name"), ("student",), ("employee",), ("person",)),
    ),
)


# --- Tokens ---
def header_tokens(header: str) -> tuple[str, ...]:
    spaced = _CAMEL_BOUNDARY.sub("_", header.strip()).lower()
    return tuple(token for token in _SEPARATORS.split(spaced) if token)


def _contains_run(tokens: tuple[str, ...], phrase: tuple[str, ...]) -> bool:
    width = len(phrase)
    return any(tokens[start : start + width] == phrase for start in range(len(tokens) - width + 1))


# --- Hints ---
def hints_for(header: str) -> tuple[EntityType, ...]:
    tokens = header_tokens(header)
    return tuple(
        entity
        for entity, phrases in HEADER_HINTS
        if any(_contains_run(tokens, phrase) for phrase in phrases)
    )
