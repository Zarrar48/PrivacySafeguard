import io
import zipfile
from pathlib import Path

import pandas as pd
import pytest
from openpyxl import Workbook

from app.domain.enums import FileFormat
from app.domain.errors import (
    ColumnLimitExceeded,
    EmptyDataset,
    InvalidFile,
    RowLimitExceeded,
    SheetNotFound,
)
from app.infrastructure.parsers import TabularReader
from app.infrastructure.parsers.reader import frame_to_dataset

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


def reader(max_rows: int = 1000, max_columns: int = 50) -> TabularReader:
    return TabularReader(max_rows, max_columns)


def workbook_bytes(sheets: dict[str, list[list[object]]]) -> bytes:
    workbook = Workbook()
    workbook.remove(workbook.active)
    for title, rows in sheets.items():
        sheet = workbook.create_sheet(title)
        for row in rows:
            sheet.append(row)
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


# --- Column names ---
@pytest.mark.parametrize(
    ("headers", "expected"),
    [
        (["name", "age", "a_2"], ("name", "age", "a_2")),
        (["a", "a"], ("a", "a_2")),
        (["a", " a "], ("a", "a_2")),
        (["a", "a", "a_2"], ("a", "a_2", "a_2_2")),
        (["a", "a_2", "a"], ("a", "a_2", "a_3")),
        (["a", "a", "a_2", "a_2"], ("a", "a_2", "a_2_2", "a_2_3")),
        (["", "column_1"], ("column_1", "column_1_2")),
        (["column_2", ""], ("column_2", "column_2_2")),
        (["column_2_2", "", "column_2"], ("column_2_2", "column_2", "column_2_3")),
        (["Unnamed: 0", "column_1"], ("column_1", "column_1_2")),
    ],
)
def test_normalized_headers_preserve_every_source_column(
    headers: list[str], expected: tuple[str, ...]
) -> None:
    rows = [[f"first-{index}" for index in range(len(headers))]]
    rows.append([f"00{index}" for index in range(len(headers))])
    frame = pd.DataFrame(rows, columns=headers)

    dataset = frame_to_dataset(frame, FileFormat.CSV, None)

    assert dataset.columns == expected
    assert len(dataset.data) == len(headers)
    assert dataset.rows() == rows
    for index, name in enumerate(expected):
        assert dataset.column(name) == [row[index] for row in rows]


# --- CSV ---
def test_reads_sample_csv(sample_csv_bytes: bytes) -> None:
    result = reader().read(sample_csv_bytes, FileFormat.CSV, None)
    dataset = result.dataset
    assert dataset.columns == (
        "name",
        "cnic",
        "phone",
        "email",
        "age",
        "city",
        "department",
        "salary",
    )
    assert dataset.row_count == 3
    assert dataset.column("phone")[2] == "03031122334"
    assert dataset.column("cnic")[0] == "35202-1234567-1"
    assert result.sheets == ()


def test_keeps_leading_zeros_and_blank_cells() -> None:
    data = b"phone,note\n03011234567,\n0302,x\n"
    dataset = reader().read(data, FileFormat.CSV, None).dataset
    assert dataset.column("phone") == ["03011234567", "0302"]
    assert dataset.column("note") == ["", "x"]


def test_strips_utf8_bom() -> None:
    dataset = reader().read(b"\xef\xbb\xbfname,age\nAli,20\n", FileFormat.CSV, None).dataset
    assert dataset.columns == ("name", "age")


def test_falls_back_to_cp1252() -> None:
    dataset = reader().read("name\nJos\xe9\n".encode("cp1252"), FileFormat.CSV, None).dataset
    assert dataset.column("name") == ["Jos\xe9"]


@pytest.mark.parametrize("delimiter", [";", "\t"])
def test_detects_delimiter(delimiter: str) -> None:
    text = f"a{delimiter}b{delimiter}c\n1{delimiter}2{delimiter}3\n"
    dataset = reader().read(text.encode(), FileFormat.CSV, None).dataset
    assert dataset.columns == ("a", "b", "c")
    assert dataset.column("c") == ["3"]


def test_names_blank_and_duplicate_headers() -> None:
    dataset = reader().read(b"a,,a,\n1,2,3,4\n", FileFormat.CSV, None).dataset
    assert dataset.columns == ("a", "column_2", "a.1", "column_4")
    assert dataset.rows() == [["1", "2", "3", "4"]]


@pytest.mark.parametrize(
    ("payload", "expected", "rows"),
    [
        (b"a, a\n1,2\n", ("a", "a_2"), [["1", "2"]]),
        (b"a, a ,a_2\n1,2,3\n", ("a", "a_2", "a_2_2"), [["1", "2", "3"]]),
        (
            b"column_2_2,,column_2\n1,2,3\n",
            ("column_2_2", "column_2", "column_2_3"),
            [["1", "2", "3"]],
        ),
    ],
)
def test_deduplicates_normalized_headers_without_losing_values(
    payload: bytes, expected: tuple[str, ...], rows: list[list[str]]
) -> None:
    dataset = reader().read(payload, FileFormat.CSV, None).dataset
    assert dataset.columns == expected
    assert dataset.rows() == rows


@pytest.mark.parametrize(
    ("payload", "error"),
    [
        (b"", EmptyDataset),
        (b"name,age\n", EmptyDataset),
        (b"a,b\n1,2,3,4\n5\n", InvalidFile),
        (b"\x00\x01\x02binary", InvalidFile),
        (b"\x81\x8d\x8f\x90,x\n1,2\n", InvalidFile),
    ],
)
def test_rejects_invalid_csv(payload: bytes, error: type[Exception]) -> None:
    with pytest.raises(error):
        reader().read(payload, FileFormat.CSV, None)


def test_enforces_row_limit() -> None:
    data = ("a\n" + "1\n" * 11).encode()
    with pytest.raises(RowLimitExceeded):
        reader(max_rows=10).read(data, FileFormat.CSV, None)
    assert reader(max_rows=11).read(data, FileFormat.CSV, None).dataset.row_count == 11


def test_enforces_column_limit() -> None:
    data = (",".join(f"c{index}" for index in range(6)) + "\n" + ",".join("1" * 6) + "\n").encode()
    with pytest.raises(ColumnLimitExceeded):
        reader(max_columns=5).read(data, FileFormat.CSV, None)


# --- Excel ---
def test_reads_sample_xlsx_with_sheet_list(sample_xlsx_bytes: bytes) -> None:
    result = reader().read(sample_xlsx_bytes, FileFormat.XLSX, None)
    assert [sheet.name for sheet in result.sheets] == ["Students", "Notes"]
    assert result.dataset.sheet == "Students"
    assert result.dataset.row_count == 3
    assert result.sheets[0].column_count == 8
    assert result.dataset.column("phone")[2] == "03031122334"


def test_selects_named_sheet(sample_xlsx_bytes: bytes) -> None:
    with pytest.raises(EmptyDataset):
        reader().read(sample_xlsx_bytes, FileFormat.XLSX, "Notes")
    with pytest.raises(SheetNotFound):
        reader().read(sample_xlsx_bytes, FileFormat.XLSX, "Missing")


def test_excel_numbers_become_text() -> None:
    data = workbook_bytes({"S": [["id", "salary"], ["03001234567", 50000], ["x", 52000.5]]})
    dataset = reader().read(data, FileFormat.XLSX, None).dataset
    assert dataset.column("id") == ["03001234567", "x"]
    assert dataset.column("salary") == ["50000", "52000.5"]


def test_reads_xls() -> None:
    data = (FIXTURES / "sample.xls").read_bytes()
    result = reader().read(data, FileFormat.XLS, None)
    assert result.dataset.row_count == 3
    assert result.dataset.columns[0] == "name"
    assert result.sheets[0].name == "Students"


def test_rejects_wrong_signatures() -> None:
    with pytest.raises(InvalidFile):
        reader().read(b"not a zip", FileFormat.XLSX, None)
    with pytest.raises(InvalidFile):
        reader().read(b"not an ole file", FileFormat.XLS, None)


def test_rejects_zip_without_workbook() -> None:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("hello.txt", "hi")
    with pytest.raises(InvalidFile):
        reader().read(buffer.getvalue(), FileFormat.XLSX, None)


def test_rejects_macro_workbooks() -> None:
    original = zipfile.ZipFile(io.BytesIO(workbook_bytes({"S": [["a"], ["1"]]})))
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name in original.namelist():
            archive.writestr(name, original.read(name))
        archive.writestr("xl/vbaProject.bin", b"macro")
    with pytest.raises(InvalidFile):
        reader().read(buffer.getvalue(), FileFormat.XLSX, None)


def test_rejects_oversized_uncompressed_workbook(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.infrastructure.parsers.reader.MAX_XLSX_UNCOMPRESSED_BYTES", 10)
    with pytest.raises(InvalidFile):
        reader().read(workbook_bytes({"S": [["a"], ["1"]]}), FileFormat.XLSX, None)
