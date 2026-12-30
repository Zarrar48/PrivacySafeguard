import csv
import io
import warnings
import zipfile
from typing import Literal

import pandas as pd

from app.domain.entities import Dataset, ReadResult, SheetInfo
from app.domain.enums import TEXT_FORMATS, FileFormat
from app.domain.errors import (
    ColumnLimitExceeded,
    EmptyDataset,
    InvalidFile,
    RowLimitExceeded,
    SheetNotFound,
)

ZIP_MAGIC = b"PK\x03\x04"
OLE_MAGIC = bytes.fromhex("D0CF11E0A1B11AE1")
MAX_XLSX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024
CSV_ENCODINGS = ("utf-8-sig", "utf-8", "cp1252")
CSV_DELIMITERS = (",", ";", "\t", "|")
DEFAULT_DELIMITER: dict[FileFormat, str] = {
    FileFormat.CSV: ",",
    FileFormat.TSV: "\t",
    FileFormat.TXT: "\t",
}
BINARY_PROBE_BYTES = 65536


# --- Column names ---
def clean_column_names(raw_names: list[object]) -> tuple[str, ...]:
    names: list[str] = []
    seen: dict[str, int] = {}
    assigned: set[str] = set()
    for index, raw in enumerate(raw_names):
        name = str(raw).strip()
        if not name or name.startswith("Unnamed:"):
            name = f"column_{index + 1}"
        count = seen.get(name, 0) + 1
        candidate = name if count == 1 else f"{name}_{count}"
        while candidate in assigned:
            count += 1
            candidate = f"{name}_{count}"
        seen[name] = count
        assigned.add(candidate)
        names.append(candidate)
    return tuple(names)


def frame_to_dataset(
    frame: pd.DataFrame, file_format: FileFormat, sheet: str | None, delimiter: str | None = None
) -> Dataset:
    names = clean_column_names(list(frame.columns))
    frame = frame.copy()
    frame.columns = pd.Index(names)
    data = {
        name: [str(value) for value in frame.iloc[:, position].fillna("").tolist()]
        for position, name in enumerate(names)
    }
    return Dataset(
        columns=names, data=data, source_format=file_format, sheet=sheet, delimiter=delimiter
    )


class TabularReader:
    def __init__(self, max_rows: int, max_columns: int) -> None:
        self._max_rows = max_rows
        self._max_columns = max_columns

    def read(self, data: bytes, file_format: FileFormat, sheet: str | None) -> ReadResult:
        if file_format in TEXT_FORMATS:
            return self._read_text(data, file_format)
        return self._read_excel(data, file_format, sheet)

    # --- Delimited text ---
    def _read_text(self, data: bytes, file_format: FileFormat) -> ReadResult:
        text = self._decode(data)
        delimiter = self._detect_delimiter(text, DEFAULT_DELIMITER[file_format])
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("error", pd.errors.ParserWarning)
                frame = pd.read_csv(
                    io.StringIO(text),
                    sep=delimiter,
                    dtype=str,
                    keep_default_na=False,
                    index_col=False,
                    nrows=self._max_rows + 1,
                )
        except pd.errors.EmptyDataError:
            raise EmptyDataset from None
        except (pd.errors.ParserError, pd.errors.ParserWarning, ValueError):
            raise InvalidFile from None
        dataset = self._finalize(frame, file_format, None, delimiter)
        return ReadResult(dataset=dataset, sheets=())

    @staticmethod
    def _decode(data: bytes) -> str:
        if b"\x00" in data[:BINARY_PROBE_BYTES]:
            raise InvalidFile
        for encoding in CSV_ENCODINGS:
            try:
                return data.decode(encoding)
            except UnicodeDecodeError:
                continue
        raise InvalidFile

    @staticmethod
    def _detect_delimiter(text: str, default: str) -> str:
        first_line = text.split("\n", 1)[0]
        best, best_count = default, 1
        for delimiter in CSV_DELIMITERS:
            try:
                fields = next(csv.reader([first_line], delimiter=delimiter), [])
            except csv.Error:
                continue
            if len(fields) > best_count:
                best, best_count = delimiter, len(fields)
        return best

    # --- Excel ---
    def _read_excel(self, data: bytes, file_format: FileFormat, sheet: str | None) -> ReadResult:
        self._check_excel_container(data, file_format)
        engine: Literal["openpyxl", "xlrd"] = (
            "openpyxl" if file_format is FileFormat.XLSX else "xlrd"
        )
        try:
            frames = pd.read_excel(
                io.BytesIO(data),
                sheet_name=None,
                dtype=str,
                keep_default_na=False,
                engine=engine,
            )
        except Exception:
            raise InvalidFile from None
        if not frames:
            raise EmptyDataset
        names = list(frames)
        selected = sheet if sheet is not None else names[0]
        if selected not in frames:
            raise SheetNotFound
        sheets = tuple(
            SheetInfo(name=name, row_count=len(frame), column_count=len(frame.columns))
            for name, frame in frames.items()
        )
        dataset = self._finalize(frames[selected], file_format, selected)
        return ReadResult(dataset=dataset, sheets=sheets)

    @staticmethod
    def _check_excel_container(data: bytes, file_format: FileFormat) -> None:
        if file_format is FileFormat.XLS:
            if not data.startswith(OLE_MAGIC):
                raise InvalidFile
            return
        if not data.startswith(ZIP_MAGIC):
            raise InvalidFile
        try:
            archive = zipfile.ZipFile(io.BytesIO(data))
        except zipfile.BadZipFile:
            raise InvalidFile from None
        members = archive.infolist()
        names = {member.filename.lower() for member in members}
        total = sum(member.file_size for member in members)
        has_macros = any(name.endswith("vbaproject.bin") for name in names)
        if total > MAX_XLSX_UNCOMPRESSED_BYTES or has_macros or "xl/workbook.xml" not in names:
            raise InvalidFile

    # --- Shared ---
    def _finalize(
        self,
        frame: pd.DataFrame,
        file_format: FileFormat,
        sheet: str | None,
        delimiter: str | None = None,
    ) -> Dataset:
        if len(frame.columns) == 0 or len(frame) == 0:
            raise EmptyDataset
        if len(frame.columns) > self._max_columns:
            raise ColumnLimitExceeded
        if len(frame) > self._max_rows:
            raise RowLimitExceeded
        return frame_to_dataset(frame, file_format, sheet, delimiter)
