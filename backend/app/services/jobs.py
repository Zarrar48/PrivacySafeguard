from dataclasses import replace

from app.core.config import Settings
from app.core.security import sanitize_stem
from app.domain.bundle import key_file_bytes
from app.domain.entities import Job
from app.domain.enums import FileFormat, JobKind, JobStatus, OutputKind
from app.domain.errors import Expired, JobNotFound
from app.domain.ports import Clock, FileRepository, JobRepository, KeyRepository
from app.services.results import DownloadPayload

MEDIA_TYPES: dict[str, str] = {
    "pguard": "application/octet-stream",
    "key": "text/plain; charset=utf-8",
    "audit": "application/json",
    FileFormat.CSV.value: "text/csv; charset=utf-8",
    FileFormat.XLSX.value: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}


class JobService:
    def __init__(
        self,
        files: FileRepository,
        jobs: JobRepository,
        keys: KeyRepository,
        clock: Clock,
        settings: Settings,
    ) -> None:
        self._files = files
        self._jobs = jobs
        self._keys = keys
        self._clock = clock
        self._settings = settings

    # --- Lookup ---
    def get(self, job_id: str) -> Job:
        return self._live(job_id)

    def _live(self, job_id: str, kind: JobKind | None = None) -> Job:
        job = self._jobs.get(job_id)
        if job is None or (kind is not None and job.kind != kind):
            raise JobNotFound
        if job.status == JobStatus.EXPIRED or self._clock.now() >= job.file_expires_at:
            raise Expired
        return job

    # --- Downloads ---
    def encrypted(self, job_id: str) -> DownloadPayload:
        job = self._live(job_id, JobKind.ENCRYPT)
        data = self._files.read_output(job_id, OutputKind.ENCRYPTED)
        if data is None:
            raise Expired
        return DownloadPayload(data, job.output_name, MEDIA_TYPES["pguard"])

    def audit(self, job_id: str) -> DownloadPayload:
        job = self._live(job_id, JobKind.ENCRYPT)
        data = self._files.read_output(job_id, OutputKind.AUDIT)
        if data is None:
            raise Expired
        return DownloadPayload(
            data, f"{sanitize_stem(job.output_name)}.audit.json", MEDIA_TYPES["audit"]
        )

    def key(self, job_id: str) -> DownloadPayload:
        job = self._live(job_id, JobKind.ENCRYPT)
        if job.key_expires_at is None or self._clock.now() >= job.key_expires_at:
            self._keys.delete(job_id)
            raise Expired
        key = self._keys.read(job_id)
        if key is None:
            raise Expired
        if self._settings.key_delete_after_download:
            self._keys.delete(job_id)
        self._jobs.save(replace(job, key_downloaded=True))
        return DownloadPayload(
            key_file_bytes(key), f"{sanitize_stem(job.output_name)}.key", MEDIA_TYPES["key"]
        )

    def decrypted(self, job_id: str) -> DownloadPayload:
        job = self._live(job_id, JobKind.DECRYPT)
        if job.decrypted_downloaded:
            raise Expired
        data = self._files.read_output(job_id, OutputKind.DECRYPTED)
        if data is None:
            raise Expired
        self._files.delete_outputs(job_id)
        self._jobs.save(replace(job, decrypted_downloaded=True))
        return DownloadPayload(data, job.output_name, MEDIA_TYPES[job.file_format.value])

    # --- Purge ---
    def purge(self, job_id: str) -> None:
        if self._jobs.get(job_id) is None:
            raise JobNotFound
        self._files.delete_outputs(job_id)
        self._keys.delete(job_id)
        self._jobs.delete(job_id)
