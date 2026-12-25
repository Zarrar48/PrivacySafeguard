import csv
import io
import re
import warnings
from datetime import datetime

from openpyxl import Workbook, load_workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE, Cell, MergedCell
from openpyxl.worksheet.worksheet import Worksheet

from app.domain.entities import Dataset, WritePlan, WrittenDataset
from app.domain.enums import TEXT_FORMATS, FileFormat

FORMULA_TRIGGERS = ("=", "+", "-", "@", "\t", "\r")
DEFAULT_SHEET_TITLE = "Data"
XLSX_EXTENSION = "xlsx"
FIRST_DATA_ROW = 2
TIMESTAMP_FORMAT = "%Y-%m-%d %H:%M:%S"
TIMESTAMP_LENGTH = 19
REWRITE_CELL_LIMIT = 250_000
WRITE_CHUNK_ROWS = 50_000
DEFAULT_DELIMITER: dict[FileFormat, str] = {
    FileFormat.CSV: ",",
    FileFormat.TSV: "\t",
    FileFormat.TXT: "\t",
}
BOM_FORMATS = frozenset({FileFormat.CSV})
_SHEET_FORBIDDEN = re.compile(r"[\[\]:*?/\\]")
SCAN_SEPARATOR = "\x7f"
NEEDS_CARE = r'\x00-\x08\x0b\x0c\x0e-\x1f"\r\n'
_INTEGER = re.compile(r"-?(?:0|[1-9]\d{0,14})")
_DECIMAL = re.compile(r"-?(?:0|[1-9]\d{0,14})\.\d{1,15}")


class _Misaligned(Exception):
    pass


# --- Helpers ---
def is_formula_like(value: str) -> bool:
    return value.startswith(FORMULA_TRIGGERS)


def _clean(value: str) -> str:
    return ILLEGAL_CHARACTERS_RE.sub("", value)


# One search over the joined column skips the per-cell pass.
def _clean_column(values: list[str]) -> list[str]:
    if ILLEGAL_CHARACTERS_RE.search("\n".join(values)) is None:
        return values
    return [_clean(value) for value in values]


# Cells without control, quote, newline or delimiter characters need no quoting.
def _is_plain(values: list[str], scan: re.Pattern[str]) -> bool:
    return scan.search(SCAN_SEPARATOR.join(values)) is None


# Encoding in row chunks keeps one text copy of the file in memory at most.
def _joined_bytes(
    header: list[str], columns: list[list[str]], delimiter: str, encoding: str
) -> bytes:
    parts = [(delimiter.join(header) + "\n").encode(encoding)]
    rows = len(columns[0]) if columns else 0
    for start in range(0, rows, WRITE_CHUNK_ROWS):
        chunk = zip(*(column[start : start + WRITE_CHUNK_ROWS] for column in columns), strict=True)
        parts.append(("\n".join(map(delimiter.join, chunk)) + "\n").encode("utf-8"))
    return b"".join(parts)


def _sheet_title(sheet: str | None) -> str:
    title = _SHEET_FORBIDDEN.sub("_", sheet or "").strip()[:31]
    return title or DEFAULT_SHEET_TITLE


def restored_value(value: str) -> str | int | float | datetime:
    if _INTEGER.fullmatch(value):
        return int(value)
    if _DECIMAL.fullmatch(value):
        return float(value)
    if len(value) != TIMESTAMP_LENGTH:
        return value
    try:
        return datetime.strptime(value, TIMESTAMP_FORMAT)
    except ValueError:
        return value


class _Guard:
    def __init__(self, plan: WritePlan) -> None:
        self._guarded = plan.guarded
        self.neutralized = 0

    def column(self, column: str, values: list[str]) -> list[str]:
        if column not in self._guarded:
            return values
        result = values
        for index, value in enumerate(values):
            if is_formula_like(value):
                if result is values:
                    result = list(values)
                result[index] = f"'{value}"
                self.neutralized += 1
        return result

    def count(self, column: str, value: str) -> None:
        if column in self._guarded and is_formula_like(value):
            self.neutralized += 1


class TabularWriter:
    def write(self, dataset: Dataset, plan: WritePlan) -> WrittenDataset:
        if dataset.source_format in TEXT_FORMATS:
            return self._write_text(dataset, plan)
        cells = dataset.row_count * len(dataset.columns)
        if (
            dataset.source_format is FileFormat.XLSX
            and plan.original is not None
            and cells <= REWRITE_CELL_LIMIT
        ):
            try:
                return self._rewrite_xlsx(dataset, plan, plan.original)
            except _Misaligned:
                pass
        return self._write_xlsx(dataset, plan)

    # --- Delimited text ---
    @staticmethod
    def _write_text(dataset: Dataset, plan: WritePlan) -> WrittenDataset:
        guard = _Guard(plan)
        delimiter = dataset.delimiter or DEFAULT_DELIMITER[dataset.source_format]
        scan = re.compile(f"[{NEEDS_CARE}{re.escape(delimiter)}]")
        header = [_clean(name) for name in dataset.columns]
        plain = len(header) > 1 and _is_plain(header, scan)
        columns: list[list[str]] = []
        for name in dataset.columns:
            values = dataset.column(name)
            if plain and not _is_plain(values, scan):
                plain = False
            columns.append(guard.column(name, values if plain else _clean_column(values)))
        encoding = "utf-8-sig" if dataset.source_format in BOM_FORMATS else "utf-8"
        if plain:
            data = _joined_bytes(header, columns, delimiter, encoding)
        else:
            buffer = io.StringIO()
            writer = csv.writer(buffer, delimiter=delimiter, lineterminator="\n")
            writer.writerow(header)
            writer.writerows(zip(*columns, strict=True))
            data = buffer.getvalue().encode(encoding)
        return WrittenDataset(
            data=data,
            extension=dataset.source_format.value,
            neutralized_cells=guard.neutralized,
        )

    # --- Workbook edited in place ---
    def _rewrite_xlsx(self, dataset: Dataset, plan: WritePlan, original: bytes) -> WrittenDataset:
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                workbook = load_workbook(io.BytesIO(original))
        except Exception:
            raise _Misaligned from None
        if dataset.sheet is None or dataset.sheet not in workbook.sheetnames:
            raise _Misaligned
        sheet = workbook[dataset.sheet]
        self._check_alignment(sheet, dataset)
        guard = _Guard(plan)
        for position, name in enumerate(dataset.columns):
            if name not in plan.changed:
                continue
            for offset, value in enumerate(dataset.column(name)):
                cell = sheet.cell(row=FIRST_DATA_ROW + offset, column=position + 1)
                if isinstance(cell, MergedCell):
                    raise _Misaligned
                if value == "" and cell.value in (None, ""):
                    continue
                self._assign(cell, name, value, guard)
        if plan.selected_sheet_only:
            for name in workbook.sheetnames:
                if name != dataset.sheet:
                    workbook.remove(workbook[name])
            sheet.sheet_state = "visible"
            workbook.active = sheet
        buffer = io.BytesIO()
        workbook.save(buffer)
        return WrittenDataset(
            data=buffer.getvalue(), extension=XLSX_EXTENSION, neutralized_cells=guard.neutralized
        )

    @staticmethod
    def _check_alignment(sheet: Worksheet, dataset: Dataset) -> None:
        last_row = 0
        width = 0
        for row_number, row in enumerate(sheet.iter_rows(), start=1):
            filled = [
                position
                for position, cell in enumerate(row, start=1)
                if cell.value not in (None, "")
            ]
            if filled:
                last_row = row_number
                width = max(width, filled[-1])
        if width != len(dataset.columns) or last_row - 1 != dataset.row_count:
            raise _Misaligned

    @staticmethod
    def _assign(cell: Cell, column: str, value: str, guard: _Guard) -> None:
        value = _clean(value)
        typed = restored_value(value)
        if not isinstance(typed, str):
            cell.value = typed
            return
        guard.count(column, value)
        cell.value = value
        cell.data_type = "s"

    # --- New workbook ---
    @staticmethod
    def _write_xlsx(dataset: Dataset, plan: WritePlan) -> WrittenDataset:
        workbook = Workbook(write_only=True)
        sheet = workbook.create_sheet(title=_sheet_title(dataset.sheet))
        guard = _Guard(plan)

        def cell(column: str | None, value: str) -> object:
            value = _clean(value)
            typed = value if column is None else restored_value(value)
            if not isinstance(typed, str):
                return typed
            if not is_formula_like(value):
                return value
            if column is not None:
                guard.count(column, value)
            text_cell = WriteOnlyCell(sheet, value=value)
            text_cell.data_type = "s"
            return text_cell

        sheet.append([cell(None, name) for name in dataset.columns])
        for row in dataset.rows():
            sheet.append(
                [cell(name, value) for name, value in zip(dataset.columns, row, strict=True)]
            )
        buffer = io.BytesIO()
        workbook.save(buffer)
        return WrittenDataset(
            data=buffer.getvalue(), extension=XLSX_EXTENSION, neutralized_cells=guard.neutralized
        )
