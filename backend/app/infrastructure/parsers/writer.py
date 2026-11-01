import csv
import io
import re

from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE

from app.domain.entities import Dataset, WrittenDataset
from app.domain.enums import FileFormat

FORMULA_TRIGGERS = ("=", "+", "-", "@", "\t", "\r")
DEFAULT_SHEET_TITLE = "Data"
_SHEET_FORBIDDEN = re.compile(r"[\[\]:*?/\\]")


# --- Helpers ---
def is_formula_like(value: str) -> bool:
    return value.startswith(FORMULA_TRIGGERS)


def _clean(value: str) -> str:
    return ILLEGAL_CHARACTERS_RE.sub("", value)


def _sheet_title(sheet: str | None) -> str:
    title = _SHEET_FORBIDDEN.sub("_", sheet or "").strip()[:31]
    return title or DEFAULT_SHEET_TITLE


class TabularWriter:
    def write(self, dataset: Dataset) -> WrittenDataset:
        if dataset.source_format is FileFormat.CSV:
            return self._write_csv(dataset)
        return self._write_xlsx(dataset)

    # --- CSV ---
    @staticmethod
    def _write_csv(dataset: Dataset) -> WrittenDataset:
        buffer = io.StringIO()
        writer = csv.writer(buffer, lineterminator="\n")
        neutralized = 0

        def guard(value: str) -> str:
            nonlocal neutralized
            value = _clean(value)
            if is_formula_like(value):
                neutralized += 1
                return f"'{value}"
            return value

        writer.writerow([guard(name) for name in dataset.columns])
        for row in dataset.rows():
            writer.writerow([guard(value) for value in row])
        return WrittenDataset(
            data=buffer.getvalue().encode("utf-8-sig"),
            extension="csv",
            neutralized_cells=neutralized,
        )

    # --- XLSX ---
    @staticmethod
    def _write_xlsx(dataset: Dataset) -> WrittenDataset:
        workbook = Workbook(write_only=True)
        sheet = workbook.create_sheet(title=_sheet_title(dataset.sheet))
        neutralized = 0

        def cell(value: str) -> object:
            nonlocal neutralized
            value = _clean(value)
            if not is_formula_like(value):
                return value
            neutralized += 1
            guarded = WriteOnlyCell(sheet, value=value)
            guarded.data_type = "s"
            return guarded

        sheet.append([cell(name) for name in dataset.columns])
        for row in dataset.rows():
            sheet.append([cell(value) for value in row])
        buffer = io.BytesIO()
        workbook.save(buffer)
        return WrittenDataset(
            data=buffer.getvalue(), extension="xlsx", neutralized_cells=neutralized
        )
