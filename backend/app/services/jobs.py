from dataclasses import replace

from app.core.security import sanitize_stem
from app.domain.cells import key_file_bytes
from app.domain.entities import Job
from app.domain.enums import FileFormat, JobKind, JobStatus, OutputKind
from app.domain.errors import Expired, JobNotFound, NoKey
from app.domain.ports import Clock, FileRepository, HistoryRepository, JobRepository
from app.services.results import DownloadPayload

MEDIA_TYPES: dict[str, str] = {
    "key": "application/json",
    "audit": "application/json",
    FileFormat.CSV.value: "text/csv; charset=utf-8",
    FileFormat.TSV.value: "text/tab-separated-values; charset=utf-8",
    FileFormat.TXT.value: "text/plain; charset=utf-8",
    FileFormat.XLSX.value: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}


def media_type_for(filename: str) -> str:
    extension = filename.rsplit(".", 1)[-1].lower()
    return MEDIA_TYPES.get(extension, "application/octet-stream")


class JobService:
    def __init__(
        self,
        files: FileRepository,
        jobs: JobRepository,
        history: HistoryRepository,
        clock: Clock,
        *,
        keep_keys: bool = True,
    ) -> None:
        self._files = files
        self._jobs = jobs
        self._history = history
        self._clock = clock
        self._keep_keys = keep_keys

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
    def protected(self, job_id: str) -> DownloadPayload:
        job = self._live(job_id, JobKind.ENCRYPT)
        data = self._files.read_output(job_id, OutputKind.PROTECTED)
        if data is None:
            raise Expired
        return DownloadPayload(data, job.output_name, media_type_for(job.output_name))

    def audit(self, job_id: str) -> DownloadPayload:
        job = self._live(job_id, JobKind.ENCRYPT)
        data = self._files.read_output(job_id, OutputKind.AUDIT)
        if data is None:
            raise Expired
        return DownloadPayload(
            data, f"{sanitize_stem(job.source_name)}.audit.json", MEDIA_TYPES["audit"]
        )

    def key(self, job_id: str) -> DownloadPayload:
        job = self._live(job_id, JobKind.ENCRYPT)
        if not job.key_ids:
            raise NoKey
        keys = self._history.read_keys(job_id)
        if keys is None:
            raise Expired
        self._jobs.save(replace(job, key_downloaded=True))
        return DownloadPayload(
            key_file_bytes(keys), f"{sanitize_stem(job.source_name)}.key", MEDIA_TYPES["key"]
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
        return DownloadPayload(data, job.output_name, media_type_for(job.output_name))

    # --- Purge ---
    def purge(self, job_id: str) -> None:
        if self._jobs.get(job_id) is None:
            raise JobNotFound
        self._files.delete_outputs(job_id)
        if not self._keep_keys:
            self._history.delete(job_id)
        self._jobs.delete(job_id)
