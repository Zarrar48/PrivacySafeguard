from app.api.v1.schemas.files import (
    ColumnProfileOut,
    FileSummaryOut,
    SheetOut,
    TablePreviewOut,
)
from app.services.results import PreviewResult


def preview_to_summary(result: PreviewResult) -> FileSummaryOut:
    return FileSummaryOut(
        file_id=result.file.file_id,
        filename=result.file.display_name,
        size_bytes=result.file.size_bytes,
        format=result.file.file_format,
        sheets=[
            SheetOut(name=sheet.name, row_count=sheet.row_count, column_count=sheet.column_count)
            for sheet in result.sheets
        ],
        selected_sheet=result.selected_sheet,
        row_count=result.row_count,
        column_count=result.column_count,
        columns=[
            ColumnProfileOut(
                name=profile.name,
                dtype=profile.dtype,
                missing=profile.missing,
                unique=profile.unique,
            )
            for profile in result.columns
        ],
        preview=TablePreviewOut(columns=list(result.preview_columns), rows=result.preview_rows),
        expires_at=result.file.expires_at,
    )
