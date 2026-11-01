import io

import pytest
from openpyxl import load_workbook

from app.domain.entities import Dataset
from app.domain.enums import FileFormat
from app.infrastructure.parsers import TabularReader, TabularWriter


def dataset(fmt: FileFormat, sheet: str | None = None) -> Dataset:
    data = {
        "name": ["Ali", '=HYPERLINK("http://x")', "@cmd", "+92 3** *******"],
        "note": ["ok", "-5", "\tTab", "fine"],
    }
    return Dataset(columns=("name", "note"), data=data, source_format=fmt, sheet=sheet)


def test_csv_prefixes_formula_cells() -> None:
    written = TabularWriter().write(dataset(FileFormat.CSV))
    text = written.data.decode("utf-8-sig")
    assert written.extension == "csv"
    assert written.data.startswith(b"\xef\xbb\xbf")
    assert "'=HYPERLINK" in text
    assert "'@cmd" in text
    assert "'+92 3** *******" in text
    assert written.neutralized_cells == 5


def test_csv_round_trip_through_reader() -> None:
    plain = Dataset(
        columns=("a", "b"),
        data={"a": ["1", "x,y"], "b": ["", "line\nbreak"]},
        source_format=FileFormat.CSV,
    )
    written = TabularWriter().write(plain)
    result = TabularReader(100, 10).read(written.data, FileFormat.CSV, None)
    assert result.dataset.data == plain.data
    assert written.neutralized_cells == 0


def test_xlsx_cells_stay_strings() -> None:
    written = TabularWriter().write(dataset(FileFormat.XLSX, "People"))
    workbook = load_workbook(io.BytesIO(written.data))
    sheet = workbook["People"]
    assert written.extension == "xlsx"
    assert sheet["A2"].value == "Ali"
    assert sheet["A3"].data_type == "s"
    assert sheet["A3"].value == '=HYPERLINK("http://x")'
    assert sheet["B3"].data_type == "s"
    assert written.neutralized_cells == 5


def test_xls_source_is_written_as_xlsx() -> None:
    written = TabularWriter().write(dataset(FileFormat.XLS))
    assert written.extension == "xlsx"
    assert written.data.startswith(b"PK")


def test_xlsx_strips_illegal_characters() -> None:
    odd = Dataset(
        columns=("a",), data={"a": ["bad\x01value"]}, source_format=FileFormat.XLSX, sheet="a/b"
    )
    written = TabularWriter().write(odd)
    workbook = load_workbook(io.BytesIO(written.data))
    assert workbook.sheetnames == ["a_b"]
    assert workbook["a_b"]["A2"].value == "badvalue"


@pytest.mark.parametrize("fmt", [FileFormat.CSV, FileFormat.XLSX])
def test_header_cells_are_guarded(fmt: FileFormat) -> None:
    hostile = Dataset(columns=("=SUM(A1)",), data={"=SUM(A1)": ["1"]}, source_format=fmt)
    assert TabularWriter().write(hostile).neutralized_cells == 1
