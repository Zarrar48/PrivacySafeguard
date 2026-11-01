from datetime import timedelta

from app.core.config import Settings
from app.core.security import sanitize_filename, sanitize_stem
from app.domain.bundle import decompress, normalize_key, unpack_container, unwrap_token
from app.domain.entities import Dataset, Job
from app.domain.enums import FileFormat, JobKind, JobStatus, OutputKind
from app.domain.errors import DecryptionFailed
from app.domain.ports import (
    Cipher,
    Clock,
    DatasetReader,
    FileRepository,
    IdGenerator,
    JobRepository,
)
from app.domain.profiling import PREVIEW_ROWS
from app.services.results import DecryptResult

RESTORABLE_FORMATS = (FileFormat.CSV, FileFormat.XLSX)


class DecryptService:
    def __init__(
        self,
        reader: DatasetReader,
        cipher: Cipher,
        files: FileRepository,
        jobs: JobRepository,
        clock: Clock,
        ids: IdGenerator,
        settings: Settings,
    ) -> None:
        self._reader = reader
        self._cipher = cipher
        self._files = files
        self._jobs = jobs
        self._clock = clock
        self._ids = ids
        self._settings = settings

    # --- Use case ---
    def decrypt(self, filename: str, file_bytes: bytes, key_bytes: bytes) -> DecryptResult:
        try:
            token = unwrap_token(file_bytes)
            key = normalize_key(key_bytes)
            container = decompress(self._cipher.decrypt(token, key))
            header, payload = unpack_container(container)
            file_format = FileFormat(str(header["format"]))
            if file_format not in RESTORABLE_FORMATS:
                raise DecryptionFailed
            sheet = header.get("sheet")
            read = self._reader.read(
                payload, file_format, sheet if isinstance(sheet, str) else None
            )
            restored_name = sanitize_filename(str(header["filename"]))
        except Exception:
            raise DecryptionFailed from None
        return self._record(filename, file_format, restored_name, payload, read.dataset)

    # --- Persistence ---
    def _record(
        self,
        filename: str,
        file_format: FileFormat,
        restored_name: str,
        payload: bytes,
        dataset: Dataset,
    ) -> DecryptResult:
        now = self._clock.now()
        job = Job(
            job_id=self._ids.new_id(),
            kind=JobKind.DECRYPT,
            status=JobStatus.COMPLETED,
            created_at=now,
            file_expires_at=now + timedelta(minutes=self._settings.file_ttl_minutes),
            key_expires_at=None,
            source_name=sanitize_filename(filename),
            output_name=f"{sanitize_stem(restored_name)}.{file_format.value}",
            file_format=file_format,
            rows=dataset.row_count,
            columns=len(dataset.columns),
        )
        self._files.save_output(job.job_id, OutputKind.DECRYPTED, payload)
        self._jobs.save(job)
        return DecryptResult(
            job=job,
            file_format=file_format,
            columns=dataset.columns,
            preview_rows=dataset.rows(0, PREVIEW_ROWS),
            row_count=dataset.row_count,
        )
