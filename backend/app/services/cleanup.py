from dataclasses import replace
from datetime import datetime, timedelta

from app.domain.enums import JobStatus
from app.domain.ports import Clock, FileRepository, HistoryRepository, JobRepository
from app.services.results import SweepReport

TOMBSTONE_RETENTION = timedelta(hours=24)


class CleanupService:
    # With transient_keys, a job's saved keys are deleted when the job expires.
    def __init__(
        self,
        files: FileRepository,
        jobs: JobRepository,
        clock: Clock,
        transient_keys: HistoryRepository | None = None,
    ) -> None:
        self._files = files
        self._jobs = jobs
        self._clock = clock
        self._transient_keys = transient_keys

    def sweep(self) -> SweepReport:
        now = self._clock.now()
        return SweepReport(self._sweep_uploads(now), self._sweep_jobs(now), now)

    # --- Uploads ---
    def _sweep_uploads(self, now: datetime) -> int:
        count = 0
        for upload in self._files.list_uploads():
            if upload.expired:
                if now >= upload.expires_at + TOMBSTONE_RETENTION:
                    self._files.delete_upload(upload.file_id)
            elif now >= upload.expires_at:
                self._files.expire_upload(upload.file_id)
                count += 1
        return count

    # --- Jobs ---
    def _sweep_jobs(self, now: datetime) -> int:
        expired = 0
        for job in self._jobs.list_jobs():
            if job.status == JobStatus.EXPIRED:
                if now >= job.file_expires_at + TOMBSTONE_RETENTION:
                    self._jobs.delete(job.job_id)
                continue
            if now >= job.file_expires_at:
                self._files.delete_outputs(job.job_id)
                if self._transient_keys is not None:
                    self._transient_keys.delete(job.job_id)
                self._jobs.save(replace(job, status=JobStatus.EXPIRED))
                expired += 1
        return expired
