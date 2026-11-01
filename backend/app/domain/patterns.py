import re
from datetime import date, datetime

CNIC_PATTERN = r"(?<!\d)\d{5}-\d{7}-\d(?!\d)"
PHONE_PATTERN = r"(?<![\w+])(?:(?:\+|00)?92[\s-]?|0)?3\d{2}[\s-]?\d{7}(?!\d)"
CNIC_RE = re.compile(CNIC_PATTERN)
PHONE_RE = re.compile(PHONE_PATTERN)
BARE_CNIC_RE = re.compile(r"(?<!\d)\d{13}(?!\d)")

CNIC_CONFIDENCE = 0.9
PHONE_CONFIDENCE = 0.8
BARE_CNIC_CONFIDENCE = 0.6

MAX_AGE = 120
DATE_FORMATS = (
    "%Y-%m-%d",
    "%Y/%m/%d",
    "%d/%m/%Y",
    "%d-%m-%Y",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%dT%H:%M:%S",
)
_AMOUNT_RE = re.compile(r"^(?:rs\.?|pkr|\$)?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?$", re.IGNORECASE)


# --- Value checks ---
def matches_cnic(value: str) -> bool:
    return CNIC_RE.fullmatch(value.strip()) is not None


def matches_bare_cnic(value: str) -> bool:
    return BARE_CNIC_RE.fullmatch(value.strip()) is not None


def matches_phone(value: str) -> bool:
    return PHONE_RE.fullmatch(value.strip()) is not None


def parse_age(value: str) -> int | None:
    text = value.strip()
    if not text.isdigit():
        return None
    age = int(text)
    return age if age <= MAX_AGE else None


def parse_amount(value: str) -> float | None:
    match = _AMOUNT_RE.match(value.strip())
    if match is None:
        return None
    whole = match.group(1).replace(",", "")
    return float(whole + (match.group(2) or ""))


def parse_date(value: str) -> date | None:
    text = value.strip()
    for pattern in DATE_FORMATS:
        try:
            return datetime.strptime(text, pattern).date()
        except ValueError:
            continue
    return None
