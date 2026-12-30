from collections.abc import Iterator

import pytest

from app.domain.entities import ColumnProfile, Dataset
from app.domain.enums import FileFormat
from app.domain.profiling import DTYPE_SAMPLE_SIZE, infer_dtype, preview_rows, profile_columns


def make_dataset(data: dict[str, list[str]]) -> Dataset:
    return Dataset(columns=tuple(data), data=data, source_format=FileFormat.CSV)


def test_infer_dtype_integer_decimal_date_text() -> None:
    assert infer_dtype(["1", "22", "-3"]) == "integer"
    assert infer_dtype(["1.5", "2", "3.25"]) == "decimal"
    assert infer_dtype(["2024-01-31", "2023-12-01"]) == "date"
    assert infer_dtype(["31/01/2024", "01/12/2023"]) == "date"
    assert infer_dtype(["Ali", "Sara"]) == "text"


def test_leading_zero_values_are_text() -> None:
    assert infer_dtype(["03011234567", "03021234567"]) == "text"


def test_empty_column_is_empty() -> None:
    assert infer_dtype(["", "  ", ""]) == "empty"


def test_profile_counts_missing_and_unique() -> None:
    dataset = make_dataset(
        {"city": ["Lahore", "", "Lahore", "Multan"], "age": ["1", "2", "3", "4"]}
    )
    profiles = {profile.name: profile for profile in profile_columns(dataset)}
    assert profiles["city"].missing == 1
    assert profiles["city"].unique == 2
    assert profiles["age"].dtype == "integer"
    assert profiles["age"].unique == 4


@pytest.mark.parametrize(
    ("values", "dtype", "missing", "unique"),
    [
        ([], "empty", 0, 0),
        (["", " ", "\t", "\n", "\u00a0"], "empty", 5, 0),
        ([" 1 ", "1", "1 ", "-3", ""], "integer", 1, 4),
        (["1", " 2.50 ", "-3.25", "", "\t"], "decimal", 2, 3),
        (
            [
                "2024-01-31",
                "2024/01/31",
                "31/01/2024",
                "31-01-2024",
                "2024-01-31 12:30:45",
                " 2024-01-31T12:30:45 ",
                "",
            ],
            "date",
            1,
            6,
        ),
        (["2024-02-30", "2024-01-31"], "text", 0, 2),
        (["1", "2024-01-31", "text"], "text", 0, 3),
        (["01", "1"], "text", 0, 2),
        (["x", " x", "x ", "\u00a0x\u00a0", "", " "], "text", 2, 4),
        (["same", "same", "", "same"], "text", 1, 1),
    ],
)
def test_inference_and_profiles_preserve_value_semantics(
    values: list[str], dtype: str, missing: int, unique: int
) -> None:
    original = values.copy()
    assert infer_dtype(values) == dtype
    assert profile_columns(make_dataset({"column": values})) == (
        ColumnProfile("column", dtype, missing, unique),
    )
    assert values == original


@pytest.mark.parametrize(
    ("sample_value", "dtype"),
    [("1", "integer"), ("1.5", "decimal"), ("2024-01-31", "date"), ("text", "text")],
)
def test_values_beyond_sample_only_affect_missing_and_unique_counts(
    sample_value: str, dtype: str
) -> None:
    values = ["", " \t"] + [sample_value, ""] * DTYPE_SAMPLE_SIZE
    values.extend(["beyond", " beyond ", "", "\t"])
    assert infer_dtype(values) == dtype
    assert profile_columns(make_dataset({"column": values})) == (
        ColumnProfile("column", dtype, DTYPE_SAMPLE_SIZE + 4, 3),
    )


def test_inference_includes_the_last_sample_value() -> None:
    values = ["1"] * (DTYPE_SAMPLE_SIZE - 1) + ["1.5", "text"]
    assert infer_dtype(values) == "decimal"
    assert profile_columns(make_dataset({"column": values}))[0].dtype == "decimal"


def test_standalone_inference_stops_after_collecting_the_sample() -> None:
    visited: list[str] = []

    class SampleBoundedValues(list[str]):
        def __iter__(self) -> Iterator[str]:
            for index, value in enumerate(super().__iter__()):
                assert index < 2 * DTYPE_SAMPLE_SIZE, "Inference scanned beyond its sample."
                visited.append(value)
                yield value

    values = SampleBoundedValues(["", " 1 "] * DTYPE_SAMPLE_SIZE + ["", "text"])
    assert infer_dtype(values) == "integer"
    assert len(visited) == 2 * DTYPE_SAMPLE_SIZE


def test_profiling_filters_each_source_column_once() -> None:
    class SinglePassValues(list[str]):
        iterations = 0

        def __iter__(self) -> Iterator[str]:
            self.iterations += 1
            assert self.iterations == 1, "Profiling filtered the source column again."
            return super().__iter__()

    values = SinglePassValues([" 1 ", "", "1", "\t", " 1 "])
    assert profile_columns(make_dataset({"column": values})) == (
        ColumnProfile("column", "integer", 2, 2),
    )
    assert values.iterations == 1


def test_preview_rows_limits_rows() -> None:
    dataset = make_dataset({"a": [str(index) for index in range(50)], "b": ["x"] * 50})
    rows = preview_rows(dataset, 5)
    assert rows == [[str(index), "x"] for index in range(5)]
