import csv
import io
from datetime import datetime

import pytest
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font

from app.domain.entities import Dataset, WritePlan
from app.domain.enums import FileFormat
from app.infrastructure.parsers import TabularReader, TabularWriter
from app.infrastructure.parsers.writer import restored_value

READER = TabularReader(100, 10)
WRITER = TabularWriter()


def dataset(fmt: FileFormat, sheet: str | None = None, delimiter: str | None = None) -> Dataset:
    data = {
        "name": ["Ali", '=HYPERLINK("http://x")', "@cmd", "+92 3** *******"],
        "note": ["ok", "-5", "\tTab", "fine"],
    }
    return Dataset(("name", "note"), data, fmt, sheet, delimiter)


def plan(
    *guarded: str, original: bytes | None = None, selected_sheet_only: bool = False
) -> WritePlan:
    return WritePlan(
        original=original,
        changed=frozenset(guarded),
        guarded=frozenset(guarded),
        selected_sheet_only=selected_sheet_only,
    )


# --- Delimited text ---
def test_only_generated_cells_are_neutralized() -> None:
    written = WRITER.write(dataset(FileFormat.CSV), plan("name"))
    text = written.data.decode("utf-8-sig")
    assert written.extension == "csv"
    assert written.data.startswith(b"\xef\xbb\xbf")
    assert "'=HYPERLINK" in text
    assert "'@cmd" in text
    assert "'+92 3** *******" in text
    assert ",-5\n" in text
    assert "'-5" not in text
    assert written.neutralized_cells == 3


def test_control_characters_are_removed_only_where_they_appear() -> None:
    data = {"name": ["Ali", "Bilal", "=Sum"], "note": ["a", "b", "c"]}
    source = Dataset(("name", "note"), data, FileFormat.CSV)
    written = WRITER.write(source, plan("name"))
    lines = written.data.decode("utf-8-sig").splitlines()
    assert lines == ["name,note", "Ali,a", "Bilal,b", "'=Sum,c"]
    assert written.neutralized_cells == 1
    assert data["name"] == ["Ali", "Bilal", "=Sum"]


@pytest.mark.parametrize(
    ("columns", "fmt"),
    [
        ({"a": ["1", "", " x ", "'q"], "b": ["PG1.ab.c", "y", "", "z"]}, FileFormat.CSV),
        ({"a": ["1, 2", "x"], "b": ['say "hi"', "y"]}, FileFormat.CSV),
        ({"a": ["line\nbreak", "x"], "b": ["\r", "y"]}, FileFormat.CSV),
        ({"a": ["tab\there", "x"], "b": ["y", "z"]}, FileFormat.TSV),
        ({"only": ["", "x", ""]}, FileFormat.CSV),
        ({"a": [], "b": []}, FileFormat.CSV),
    ],
)
def test_text_output_matches_the_csv_module(columns: dict[str, list[str]], fmt: FileFormat) -> None:
    source = Dataset(tuple(columns), columns, fmt)
    written = WRITER.write(source, plan())
    expected = io.StringIO()
    writer = csv.writer(
        expected, delimiter="," if fmt is FileFormat.CSV else "\t", lineterminator="\n"
    )
    writer.writerow(list(columns))
    writer.writerows(zip(*columns.values(), strict=True))
    assert written.data.decode("utf-8-sig") == expected.getvalue()


def test_untouched_values_are_written_back_unchanged() -> None:
    written = WRITER.write(dataset(FileFormat.CSV), plan())
    assert written.neutralized_cells == 0
    result = READER.read(written.data, FileFormat.CSV, None)
    assert result.dataset.data == dataset(FileFormat.CSV).data


@pytest.mark.parametrize(
    ("fmt", "delimiter"),
    [(FileFormat.CSV, ","), (FileFormat.CSV, ";"), (FileFormat.TSV, "\t"), (FileFormat.TXT, "|")],
)
def test_text_formats_keep_their_delimiter_and_round_trip(fmt: FileFormat, delimiter: str) -> None:
    plain = Dataset(("a", "b"), {"a": ["1", "x,y"], "b": ["", "line\nbreak"]}, fmt, None, delimiter)
    written = WRITER.write(plain, plan())
    assert written.extension == fmt.value
    assert written.data.decode("utf-8-sig").splitlines()[0] == f"a{delimiter}b"
    assert written.data.startswith(b"\xef\xbb\xbf") == (fmt is FileFormat.CSV)
    result = READER.read(written.data, fmt, None)
    assert result.dataset.data == plain.data
    assert result.dataset.delimiter == delimiter


def test_header_names_are_kept() -> None:
    hostile = Dataset(("=SUM(A1)",), {"=SUM(A1)": ["1"]}, FileFormat.CSV)
    written = WRITER.write(hostile, plan("=SUM(A1)"))
    assert written.data.decode("utf-8-sig").startswith("=SUM(A1)\n")
    assert written.neutralized_cells == 0


# --- Workbooks ---
def source_workbook(
    extra_sheet_state: str = "visible", selected_sheet_state: str = "visible"
) -> bytes:
    workbook = Workbook()
    people = workbook.active
    assert people is not None
    people.title = "People"
    people.append(["name", "cnic", "joined", "salary"])
    people.append(["Ayesha Khan", "35202-1234567-1", datetime(2024, 3, 1), 120000])
    people.append(["Bilal Ahmed", "42101-7654321-3", datetime(2023, 7, 15), 95000.5])
    people["A1"].font = Font(bold=True)
    people["C2"].number_format = "dd/mm/yyyy"
    notes = workbook.create_sheet("Notes")
    notes.append(["Synthetic data only", 42])
    notes.sheet_state = extra_sheet_state
    people.sheet_state = selected_sheet_state
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


@pytest.mark.parametrize(
    ("extra_sheet_state", "selected_sheet_state"),
    [
        ("visible", "visible"),
        ("hidden", "visible"),
        ("veryHidden", "visible"),
        ("visible", "hidden"),
        ("visible", "veryHidden"),
    ],
)
def test_protected_workbooks_keep_only_the_selected_sheet(
    extra_sheet_state: str, selected_sheet_state: str
) -> None:
    original = source_workbook(extra_sheet_state, selected_sheet_state)
    read = READER.read(original, FileFormat.XLSX, "People").dataset
    sealed = read.with_columns({"cnic": ["PG1.token-a", "=risky"]})
    written = WRITER.write(sealed, plan("cnic", original=original, selected_sheet_only=True))
    workbook = load_workbook(io.BytesIO(written.data))
    people = workbook["People"]
    assert workbook.sheetnames == ["People"]
    assert people.sheet_state == "visible"
    assert workbook.active is people
    assert people["B2"].value == "PG1.token-a"
    assert people["B3"].value == "=risky"
    assert people["B3"].data_type == "s"
    assert people["A1"].font.bold
    assert people["C2"].value == datetime(2024, 3, 1)
    assert people["C2"].number_format == "dd/mm/yyyy"
    assert people["D2"].value == 120000
    assert people["D3"].value == 95000.5
    assert written.neutralized_cells == 1


def test_plain_rewrite_preserves_other_sheets_and_restores_types() -> None:
    original = source_workbook()
    read = READER.read(original, FileFormat.XLSX, "People").dataset
    written = WRITER.write(read, WritePlan(original=original, changed=frozenset(read.columns)))
    workbook = load_workbook(io.BytesIO(written.data))
    assert workbook.sheetnames == ["People", "Notes"]
    assert workbook["Notes"]["B1"].value == 42
    people = workbook["People"]
    assert people["C3"].value == datetime(2023, 7, 15)
    assert people["D2"].value == 120000
    assert people["B2"].value == "35202-1234567-1"


def test_merged_cells_fall_back_to_a_new_workbook() -> None:
    workbook = Workbook()
    sheet = workbook.active
    assert sheet is not None
    sheet.title = "S"
    sheet.append(["a", "b"])
    sheet.append(["1", "2"])
    sheet.append(["3", "4"])
    sheet.merge_cells("A2:A3")
    buffer = io.BytesIO()
    workbook.save(buffer)
    read = READER.read(buffer.getvalue(), FileFormat.XLSX, "S").dataset
    changed = read.with_columns({"a": ["PG1.x", "PG1.y"]})
    written = WRITER.write(changed, plan("a", original=buffer.getvalue(), selected_sheet_only=True))
    rebuilt = load_workbook(io.BytesIO(written.data))
    assert rebuilt.sheetnames == ["S"]
    assert [cell.value for cell in rebuilt["S"]["A"]] == ["a", "PG1.x", "PG1.y"]


def test_formula_like_values_stay_text_in_new_workbooks() -> None:
    written = WRITER.write(dataset(FileFormat.XLSX, "People"), plan("name"))
    sheet = load_workbook(io.BytesIO(written.data))["People"]
    assert written.extension == "xlsx"
    assert sheet["A2"].value == "Ali"
    assert sheet["A3"].data_type == "s"
    assert sheet["A3"].value == '=HYPERLINK("http://x")'
    assert sheet["B3"].value == -5
    assert written.neutralized_cells == 3


def test_xls_source_is_written_as_xlsx() -> None:
    written = WRITER.write(dataset(FileFormat.XLS), plan())
    assert written.extension == "xlsx"
    assert written.data.startswith(b"PK")


def test_xlsx_strips_illegal_characters() -> None:
    odd = Dataset(("a",), {"a": ["bad\x01value"]}, FileFormat.XLSX, "a/b")
    written = WRITER.write(odd, plan())
    workbook = load_workbook(io.BytesIO(written.data))
    assert workbook.sheetnames == ["a_b"]
    assert workbook["a_b"]["A2"].value == "badvalue"


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("42", 42),
        ("-7", -7),
        ("3.25", 3.25),
        ("2024-03-01 00:00:00", datetime(2024, 3, 1)),
        ("0300", "0300"),
        ("35202-1234567-1", "35202-1234567-1"),
        ("1234567890123456", "1234567890123456"),
        ("1e5", "1e5"),
        ("", ""),
    ],
)
def test_restored_value_only_converts_unambiguous_numbers_and_timestamps(
    text: str, expected: object
) -> None:
    assert restored_value(text) == expected
