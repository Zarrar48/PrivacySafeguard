from dataclasses import replace
from datetime import datetime, timedelta

from app.domain.enums import JobStatus
from app.domain.ports import Clock, FileRepository, JobRepository, KeyRepository
from app.services.results import SweepReport

TOMBSTONE_RETENTION = timedelta(hours=24)


class CleanupService:
    def __init__(
        self,
        files: FileRepository,
        jobs: JobRepository,
        keys: KeyRepository,
        clock: Clock,
    ) -> None:
        self._files = files
        self._jobs = jobs
        self._keys = keys
        self._clock = clock

    def sweep(self) -> SweepReport:
        now = self._clock.now()
        expired_uploads = self._sweep_uploads(now)
        expired_jobs, expired_keys = self._sweep_jobs(now)
        return SweepReport(expired_uploads, expired_jobs, expired_keys, now)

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
    def _sweep_jobs(self, now: datetime) -> tuple[int, int]:
        expired_jobs = 0
        expired_keys = 0
        for job in self._jobs.list_jobs():
            if job.status == JobStatus.EXPIRED:
                if now >= job.file_expires_at + TOMBSTONE_RETENTION:
                    self._jobs.delete(job.job_id)
                continue
            if job.key_expires_at is not None and now >= job.key_expires_at:
                if self._keys.read(job.job_id) is not None:
                    expired_keys += 1
                self._keys.delete(job.job_id)
            if now >= job.file_expires_at:
                self._files.delete_outputs(job.job_id)
                self._keys.delete(job.job_id)
                self._jobs.save(replace(job, status=JobStatus.EXPIRED))
                expired_jobs += 1
        return expired_jobs, expired_keys
