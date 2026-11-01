from datetime import datetime

from pydantic import BaseModel

from app.domain.enums import FileFormat


class ColumnProfileOut(BaseModel):
    name: str
    dtype: str
    missing: int
    unique: int


class SheetOut(BaseModel):
    name: str
    row_count: int
    column_count: int


class TablePreviewOut(BaseModel):
    columns: list[str]
    rows: list[list[str]]


class FileSummaryOut(BaseModel):
    file_id: str
    filename: str
    size_bytes: int
    format: FileFormat
    sheets: list[SheetOut]
    selected_sheet: str | None
    row_count: int
    column_count: int
    columns: list[ColumnProfileOut]
    preview: TablePreviewOut
    expires_at: datetime
