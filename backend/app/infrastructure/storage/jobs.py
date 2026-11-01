import json
from datetime import datetime

from app.domain.entities import Job
from app.domain.enums import FileFormat, JobKind, JobStatus, RiskLevel
from app.infrastructure.storage.layout import (
    StorageLayout,
    is_valid_id,
    read_if_exists,
    write_atomic,
)


# --- Mapping ---
def _iso(value: datetime | None) -> str | None:
    return None if value is None else value.isoformat()


def _parse(value: str | None) -> datetime | None:
    return None if value is None else datetime.fromisoformat(value)


def _level(value: str | None) -> RiskLevel | None:
    return None if value is None else RiskLevel(value)


def _encode(job: Job) -> bytes:
    payload = {
        "job_id": job.job_id,
        "kind": job.kind.value,
        "status": job.status.value,
        "created_at": job.created_at.isoformat(),
        "file_expires_at": job.file_expires_at.isoformat(),
        "key_expires_at": _iso(job.key_expires_at),
        "source_name": job.source_name,
        "output_name": job.output_name,
        "file_format": job.file_format.value,
        "rows": job.rows,
        "columns": job.columns,
        "risk_before": job.risk_before,
        "risk_after": job.risk_after,
        "risk_before_level": None if job.risk_before_level is None else job.risk_before_level.value,
        "risk_after_level": None if job.risk_after_level is None else job.risk_after_level.value,
        "key_downloaded": job.key_downloaded,
        "decrypted_downloaded": job.decrypted_downloaded,
    }
    return json.dumps(payload).encode("utf-8")


def _decode(raw: bytes) -> Job:
    payload = json.loads(raw)
    return Job(
        job_id=payload["job_id"],
        kind=JobKind(payload["kind"]),
        status=JobStatus(payload["status"]),
        created_at=datetime.fromisoformat(payload["created_at"]),
        file_expires_at=datetime.fromisoformat(payload["file_expires_at"]),
        key_expires_at=_parse(payload["key_expires_at"]),
        source_name=payload["source_name"],
        output_name=payload["output_name"],
        file_format=FileFormat(payload["file_format"]),
        rows=payload["rows"],
        columns=payload["columns"],
        risk_before=payload["risk_before"],
        risk_after=payload["risk_after"],
        risk_before_level=_level(payload["risk_before_level"]),
        risk_after_level=_level(payload["risk_after_level"]),
        key_downloaded=payload["key_downloaded"],
        decrypted_downloaded=payload["decrypted_downloaded"],
    )


class LocalJobRepository:
    def __init__(self, layout: StorageLayout) -> None:
        self._layout = layout

    def save(self, job: Job) -> None:
        write_atomic(self._layout.jobs / f"{job.job_id}.json", _encode(job))

    def get(self, job_id: str) -> Job | None:
        if not is_valid_id(job_id):
            return None
        raw = read_if_exists(self._layout.jobs / f"{job_id}.json")
        return None if raw is None else _decode(raw)

    def delete(self, job_id: str) -> None:
        if is_valid_id(job_id):
            (self._layout.jobs / f"{job_id}.json").unlink(missing_ok=True)

    def list_jobs(self) -> list[Job]:
        jobs = []
        for path in self._layout.jobs.glob("*.json"):
            raw = read_if_exists(path)
            if raw is not None:
                jobs.append(_decode(raw))
        return jobs
