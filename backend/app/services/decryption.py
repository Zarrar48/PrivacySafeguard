from datetime import timedelta

from app.core.config import Settings
from app.core.security import decrypted_filename, sanitize_filename
from app.domain.cells import Ciphers, OpenedDataset, key_ids_in, open_dataset, read_key_file
from app.domain.entities import Job, WritePlan
from app.domain.enums import FileFormat, JobKind, JobStatus, OutputKind
from app.domain.errors import EmptyDataset, FileTooLarge, NothingToDecrypt, ValidationFailed
from app.domain.formats import format_from_name
from app.domain.ports import (
    Clock,
    DatasetReader,
    DatasetWriter,
    FileRepository,
    IdGenerator,
    JobRepository,
)
from app.domain.profiling import PREVIEW_ROWS
from app.services.history import HistoryService
from app.services.results import DecryptResult


class DecryptService:
    def __init__(
        self,
        reader: DatasetReader,
        writer: DatasetWriter,
        ciphers: Ciphers,
        *,
        files: FileRepository,
        jobs: JobRepository,
        history: HistoryService,
        clock: Clock,
        ids: IdGenerator,
        settings: Settings,
    ) -> None:
        self._reader = reader
        self._writer = writer
        self._ciphers = ciphers
        self._files = files
        self._jobs = jobs
        self._history = history
        self._clock = clock
        self._ids = ids
        self._settings = settings

    # --- Use case ---
    def decrypt(
        self,
        filename: str,
        file_bytes: bytes,
        key_bytes: bytes | None,
        *,
        token: str | None = None,
        use_saved_key: bool = False,
    ) -> DecryptResult:
        display_name = sanitize_filename(filename)
        file_format = format_from_name(display_name)
        if len(file_bytes) > self._settings.max_decrypt_bytes:
            raise FileTooLarge
        if not file_bytes:
            raise EmptyDataset
        if key_bytes is None and (not use_saved_key or self._settings.hosted):
            raise ValidationFailed
        dataset = self._reader.read(file_bytes, file_format, None).dataset
        needed = key_ids_in(dataset)
        if not needed:
            raise NothingToDecrypt
        if key_bytes is not None:
            keys = read_key_file(key_bytes, self._ciphers)
        else:
            keys = self._history.saved_keys(token, needed)
        opened = open_dataset(dataset, keys, self._ciphers)
        written = self._writer.write(
            opened.dataset, WritePlan(original=file_bytes, changed=frozenset(opened.columns))
        )
        return self._record(display_name, FileFormat(written.extension), written.data, opened)

    # --- Persistence ---
    def _record(
        self, source_name: str, output_format: FileFormat, payload: bytes, opened: OpenedDataset
    ) -> DecryptResult:
        dataset = opened.dataset
        now = self._clock.now()
        job = Job(
            job_id=self._ids.new_id(),
            kind=JobKind.DECRYPT,
            status=JobStatus.COMPLETED,
            created_at=now,
            file_expires_at=now + timedelta(minutes=self._settings.file_ttl_minutes),
            source_name=source_name,
            output_name=decrypted_filename(source_name, output_format.value),
            file_format=output_format,
            rows=dataset.row_count,
            columns=len(dataset.columns),
        )
        self._files.save_output(job.job_id, OutputKind.DECRYPTED, payload)
        self._jobs.save(job)
        return DecryptResult(
            job=job,
            file_format=output_format,
            columns=dataset.columns,
            preview_rows=dataset.rows(0, PREVIEW_ROWS),
            row_count=dataset.row_count,
            decrypted_columns=opened.columns,
            decrypted_cells=opened.cells,
        )
