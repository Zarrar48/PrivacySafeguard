from app.domain.entities import Dataset
from app.domain.enums import FileFormat
from app.domain.profiling import infer_dtype, preview_rows, profile_columns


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


def test_preview_rows_limits_rows() -> None:
    dataset = make_dataset({"a": [str(index) for index in range(50)], "b": ["x"] * 50})
    rows = preview_rows(dataset, 5)
    assert rows == [[str(index), "x"] for index in range(5)]
