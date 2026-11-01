import hashlib
import secrets
from datetime import timedelta

from app import __version__
from app.core.config import Settings
from app.core.security import sanitize_stem
from app.domain.audit import build_audit
from app.domain.bundle import compress, pack_container, wrap_token
from app.domain.entities import Job
from app.domain.enums import JobKind, JobStatus, OutputKind
from app.domain.ports import (
    Cipher,
    Clock,
    DatasetWriter,
    FileRepository,
    IdGenerator,
    JobRepository,
    KeyRepository,
)
from app.services.results import ProcessResult
from app.services.workflow import ProtectionRequest, ProtectionWorkflow

SALT_BYTES = 32
PREVIEW_PROTECTED_ROWS = 10


class ProcessEncryptService:
    def __init__(
        self,
        workflow: ProtectionWorkflow,
        *,
        writer: DatasetWriter,
        cipher: Cipher,
        files: FileRepository,
        jobs: JobRepository,
        keys: KeyRepository,
        clock: Clock,
        ids: IdGenerator,
        settings: Settings,
    ) -> None:
        self._workflow = workflow
        self._writer = writer
        self._cipher = cipher
        self._files = files
        self._jobs = jobs
        self._keys = keys
        self._clock = clock
        self._ids = ids
        self._settings = settings

    def process(self, file_id: str, request: ProtectionRequest) -> ProcessResult:
        analyzed = self._workflow.analyze(file_id, request.sheet, request.overrides)
        outcome = self._workflow.protect(analyzed, request, secrets.token_bytes(SALT_BYTES))
        protected = outcome.result.dataset
        written = self._writer.write(protected)

        now = self._clock.now()
        job_id = self._ids.new_id()
        file_expires_at = now + timedelta(minutes=self._settings.file_ttl_minutes)
        key_expires_at = now + timedelta(minutes=self._settings.key_ttl_minutes)
        stem = sanitize_stem(analyzed.meta.display_name)
        header = {
            "format": written.extension,
            "filename": f"{stem}.{written.extension}",
            "sheet": protected.sheet,
            "rows": protected.row_count,
            "columns": len(protected.columns),
            "created_at": now.isoformat(),
            "app_version": __version__,
        }
        key = self._cipher.generate_key()
        token = self._cipher.encrypt(compress(pack_container(header, written.data)), key)
        encrypted = wrap_token(token)
        audit = build_audit(
            job_id=job_id,
            created_at=now,
            app_version=__version__,
            source_name=analyzed.meta.display_name,
            source_format=analyzed.meta.file_format,
            sheet=protected.sheet,
            rows=protected.row_count,
            columns=len(protected.columns),
            entities=analyzed.entities,
            risk_before=analyzed.risk_before,
            risk_after=outcome.risk_after,
            applied=outcome.result.applied,
            payload_sha256=hashlib.sha256(encrypted).hexdigest(),
            key_expires_at=key_expires_at,
            file_expires_at=file_expires_at,
            neutralized_cells=written.neutralized_cells,
        ).to_json()
        job = Job(
            job_id=job_id,
            kind=JobKind.ENCRYPT,
            status=JobStatus.COMPLETED,
            created_at=now,
            file_expires_at=file_expires_at,
            key_expires_at=key_expires_at,
            source_name=analyzed.meta.display_name,
            output_name=f"{stem}.pguard",
            file_format=analyzed.meta.file_format,
            rows=protected.row_count,
            columns=len(protected.columns),
            risk_before=analyzed.risk_before.score,
            risk_after=outcome.risk_after.score,
            risk_before_level=analyzed.risk_before.level,
            risk_after_level=outcome.risk_after.level,
        )
        self._store(job, encrypted, audit, key)
        self._files.delete_upload(file_id)
        return ProcessResult(
            job=job,
            rows_processed=protected.row_count,
            risk_before=analyzed.risk_before,
            risk_after=outcome.risk_after,
            applied=outcome.result.applied,
            protected_columns=protected.columns,
            protected_preview=protected.rows(0, PREVIEW_PROTECTED_ROWS),
            encrypted_size=len(encrypted),
            key_size=len(key) + 1,
            audit_size=len(audit),
        )

    def _store(self, job: Job, encrypted: bytes, audit: bytes, key: bytes) -> None:
        try:
            self._files.save_output(job.job_id, OutputKind.ENCRYPTED, encrypted)
            self._files.save_output(job.job_id, OutputKind.AUDIT, audit)
            self._keys.save(job.job_id, key)
            self._jobs.save(job)
        except Exception:
            self._files.delete_outputs(job.job_id)
            self._keys.delete(job.job_id)
            self._jobs.delete(job.job_id)
            raise
