import hashlib
from datetime import datetime, timedelta

from app import __version__
from app.core.config import Settings
from app.core.security import artifact_filenames
from app.domain.audit import OutputSummary, build_audit
from app.domain.cells import CellSealer, Ciphers, key_file_bytes
from app.domain.entities import (
    CellKey,
    ColumnTreatment,
    HistoryEntry,
    Job,
    WritePlan,
    WrittenDataset,
)
from app.domain.enums import JobKind, JobStatus, OutputKind, ProtectionMethod
from app.domain.errors import Expired
from app.domain.ports import (
    Clock,
    DatasetWriter,
    FileRepository,
    HistoryRepository,
    IdGenerator,
    JobRepository,
)
from app.services.results import ProcessResult
from app.services.workflow import (
    AnalyzedDataset,
    ProtectedOutcome,
    ProtectionRequest,
    ProtectionWorkflow,
)

PREVIEW_PROTECTED_ROWS = 10


class ProcessEncryptService:
    def __init__(
        self,
        workflow: ProtectionWorkflow,
        *,
        writer: DatasetWriter,
        ciphers: Ciphers,
        files: FileRepository,
        jobs: JobRepository,
        history: HistoryRepository,
        clock: Clock,
        ids: IdGenerator,
        settings: Settings,
    ) -> None:
        self._workflow = workflow
        self._writer = writer
        self._ciphers = ciphers
        self._files = files
        self._jobs = jobs
        self._history = history
        self._clock = clock
        self._ids = ids
        self._settings = settings

    def process(self, file_id: str, request: ProtectionRequest) -> ProcessResult:
        analyzed = self._workflow.analyze(file_id, request.sheet, request.overrides)
        original = self._files.read_upload(file_id)
        if original is None:
            raise Expired
        sealer = CellSealer(self._ciphers, lambda method: self._ciphers[method].generate_key())
        outcome = self._workflow.protect(analyzed, request, sealer.seal_column)
        applied = outcome.result.applied
        encrypted_columns = outcome.result.encrypted_columns
        written = self._writer.write(
            outcome.result.dataset,
            WritePlan(
                original=original, changed=frozenset(encrypted_columns), selected_sheet_only=True
            ),
        )
        keys = sealer.keys
        now = self._clock.now()
        job = self._job(self._ids.new_id(), now, analyzed, outcome, written, keys)
        output_name, key_name, audit_name = artifact_filenames(
            analyzed.meta.display_name, written.extension
        )
        audit = self._audit(job, analyzed, outcome, written, keys, output_name)
        saved = (self._history_entry(job, outcome, analyzed, keys), keys) if keys else None
        self._store(job, written.data, audit, saved)
        self._files.delete_upload(file_id)
        protected = outcome.result.dataset
        return ProcessResult(
            job=job,
            rows_processed=protected.row_count,
            risk_before=analyzed.risk_before,
            risk_after=outcome.risk_after,
            applied=applied,
            protected_columns=protected.columns,
            protected_preview=protected.rows(0, PREVIEW_PROTECTED_ROWS),
            encrypted_columns=encrypted_columns,
            keys=tuple(key.info for key in keys),
            output_name=output_name,
            key_name=key_name,
            audit_name=audit_name,
            protected_size=len(written.data),
            key_size=len(key_file_bytes(keys)) if keys else None,
            audit_size=len(audit),
            key_saved=bool(keys) and not self._settings.hosted,
        )

    # --- Records ---
    def _job(
        self,
        job_id: str,
        now: datetime,
        analyzed: AnalyzedDataset,
        outcome: ProtectedOutcome,
        written: WrittenDataset,
        keys: tuple[CellKey, ...],
    ) -> Job:
        output_name, _, _ = artifact_filenames(analyzed.meta.display_name, written.extension)
        protected = outcome.result.dataset
        return Job(
            job_id=job_id,
            kind=JobKind.ENCRYPT,
            status=JobStatus.COMPLETED,
            created_at=now,
            file_expires_at=now + timedelta(minutes=self._settings.file_ttl_minutes),
            source_name=analyzed.meta.display_name,
            output_name=output_name,
            file_format=analyzed.meta.file_format,
            rows=protected.row_count,
            columns=len(protected.columns),
            risk_before=analyzed.risk_before.score,
            risk_after=outcome.risk_after.score,
            risk_before_level=analyzed.risk_before.level,
            risk_after_level=outcome.risk_after.level,
            key_ids=tuple(key.key_id for key in keys),
        )

    def _audit(
        self,
        job: Job,
        analyzed: AnalyzedDataset,
        outcome: ProtectedOutcome,
        written: WrittenDataset,
        keys: tuple[CellKey, ...],
        output_name: str,
    ) -> bytes:
        protected = outcome.result.dataset
        return build_audit(
            job_id=job.job_id,
            created_at=job.created_at,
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
            output=OutputSummary(
                filename=output_name,
                file_format=written.extension,
                sha256=hashlib.sha256(written.data).hexdigest(),
                keys=tuple(key.info for key in keys),
                encrypted_columns=outcome.result.encrypted_columns,
                file_expires_at=job.file_expires_at,
                neutralized_cells=written.neutralized_cells,
                key_saved=not self._settings.hosted,
            ),
        ).to_json()

    @staticmethod
    def _history_entry(
        job: Job, outcome: ProtectedOutcome, analyzed: AnalyzedDataset, keys: tuple[CellKey, ...]
    ) -> HistoryEntry:
        return HistoryEntry(
            entry_id=job.job_id,
            created_at=job.created_at,
            source_name=job.source_name,
            output_name=job.output_name,
            file_format=job.file_format,
            rows=job.rows,
            columns=job.columns,
            keys=tuple(key.info for key in keys),
            treatments=tuple(
                ColumnTreatment(item.column, item.method)
                for item in outcome.result.applied
                if item.method != ProtectionMethod.NONE
            ),
            risk_before=analyzed.risk_before.score,
            risk_after=outcome.risk_after.score,
            risk_before_level=analyzed.risk_before.level,
            risk_after_level=outcome.risk_after.level,
        )

    def _store(
        self,
        job: Job,
        protected: bytes,
        audit: bytes,
        saved: tuple[HistoryEntry, tuple[CellKey, ...]] | None,
    ) -> None:
        try:
            self._files.save_output(job.job_id, OutputKind.PROTECTED, protected)
            self._files.save_output(job.job_id, OutputKind.AUDIT, audit)
            if saved is not None:
                self._history.add(*saved)
            self._jobs.save(job)
        except Exception:
            self._files.delete_outputs(job.job_id)
            self._history.delete(job.job_id)
            self._jobs.delete(job.job_id)
            raise
