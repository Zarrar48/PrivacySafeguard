import re
from datetime import datetime
from itertools import islice

from app.domain.entities import ColumnProfile, Dataset

DTYPE_SAMPLE_SIZE = 1000
PREVIEW_ROWS = 20

_INTEGER = re.compile(r"^-?(?:0|[1-9]\d*)$")
_DECIMAL = re.compile(r"^-?(?:0|[1-9]\d*)\.\d+$")
_DATE_FORMATS = (
    "%Y-%m-%d",
    "%Y/%m/%d",
    "%d/%m/%Y",
    "%d-%m-%Y",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%dT%H:%M:%S",
)


# --- Helpers ---
def non_empty(values: list[str]) -> list[str]:
    return [value for value in values if value.strip()]


def _is_date(value: str) -> bool:
    for pattern in _DATE_FORMATS:
        try:
            datetime.strptime(value, pattern)
        except ValueError:
            continue
        return True
    return False


# --- Inference ---
def infer_dtype(values: list[str]) -> str:
    sample = list(islice((value for value in values if value.strip()), DTYPE_SAMPLE_SIZE))
    return _infer_sample(sample)


def _infer_sample(sample: list[str]) -> str:
    if not sample:
        return "empty"
    if all(_INTEGER.match(value.strip()) for value in sample):
        return "integer"
    if all(_INTEGER.match(value.strip()) or _DECIMAL.match(value.strip()) for value in sample):
        return "decimal"
    if all(_is_date(value.strip()) for value in sample):
        return "date"
    return "text"


def profile_columns(dataset: Dataset) -> tuple[ColumnProfile, ...]:
    profiles = []
    for name in dataset.columns:
        values = dataset.column(name)
        present = non_empty(values)
        profiles.append(
            ColumnProfile(
                name=name,
                dtype=_infer_sample(present[:DTYPE_SAMPLE_SIZE]),
                missing=len(values) - len(present),
                unique=len(set(present)),
            )
        )
    return tuple(profiles)


def preview_rows(dataset: Dataset, limit: int = PREVIEW_ROWS) -> list[list[str]]:
    return dataset.rows(0, limit)
