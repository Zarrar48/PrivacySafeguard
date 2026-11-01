from datetime import timedelta

from app.core.config import Settings
from app.core.security import sanitize_filename
from app.domain.entities import ReadResult, UploadedFile
from app.domain.enums import FileFormat
from app.domain.errors import EmptyDataset, FileNotFound, FileTooLarge, UnsupportedFileType
from app.domain.ports import Clock, DatasetReader, FileRepository, IdGenerator
from app.domain.profiling import PREVIEW_ROWS, preview_rows, profile_columns
from app.services.loader import DatasetLoader
from app.services.results import PreviewResult

EXTENSIONS: dict[str, FileFormat] = {
    ".csv": FileFormat.CSV,
    ".xlsx": FileFormat.XLSX,
    ".xls": FileFormat.XLS,
}


def format_from_name(name: str) -> FileFormat:
    dot = name.rfind(".")
    extension = name[dot:].lower() if dot >= 0 else ""
    try:
        return EXTENSIONS[extension]
    except KeyError:
        raise UnsupportedFileType from None


class UploadService:
    def __init__(
        self,
        reader: DatasetReader,
        files: FileRepository,
        clock: Clock,
        ids: IdGenerator,
        settings: Settings,
    ) -> None:
        self._reader = reader
        self._files = files
        self._clock = clock
        self._ids = ids
        self._settings = settings
        self._loader = DatasetLoader(reader, files, clock)

    # --- Use cases ---
    def upload(self, filename: str, data: bytes, sheet: str | None) -> PreviewResult:
        display_name = sanitize_filename(filename)
        file_format = format_from_name(display_name)
        if len(data) > self._settings.max_upload_bytes:
            raise FileTooLarge
        if not data:
            raise EmptyDataset
        result = self._reader.read(data, file_format, sheet)
        now = self._clock.now()
        meta = UploadedFile(
            file_id=self._ids.new_id(),
            display_name=display_name,
            size_bytes=len(data),
            file_format=file_format,
            created_at=now,
            expires_at=now + timedelta(minutes=self._settings.file_ttl_minutes),
        )
        self._files.save_upload(meta, data)
        return self._to_preview(meta, result, PREVIEW_ROWS)

    def preview(self, file_id: str, sheet: str | None, limit: int) -> PreviewResult:
        meta, result = self._loader.load(file_id, sheet)
        return self._to_preview(meta, result, limit)

    def delete(self, file_id: str) -> None:
        if self._files.get_upload(file_id) is None:
            raise FileNotFound
        self._files.delete_upload(file_id)

    # --- Mapping ---
    @staticmethod
    def _to_preview(meta: UploadedFile, result: ReadResult, limit: int) -> PreviewResult:
        dataset = result.dataset
        return PreviewResult(
            file=meta,
            sheets=result.sheets,
            selected_sheet=dataset.sheet,
            row_count=dataset.row_count,
            column_count=len(dataset.columns),
            columns=profile_columns(dataset),
            preview_columns=dataset.columns,
            preview_rows=preview_rows(dataset, limit),
        )
