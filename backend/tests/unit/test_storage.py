from datetime import UTC, datetime, timedelta
from pathlib import Path

from app.domain.entities import Job, UploadedFile
from app.domain.enums import FileFormat, JobKind, JobStatus, OutputKind, RiskLevel
from app.infrastructure.storage import (
    LocalFileRepository,
    LocalJobRepository,
    LocalKeyRepository,
    StorageLayout,
)

NOW = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)
ID = "a" * 32


def layout(tmp_path: Path) -> StorageLayout:
    storage = StorageLayout(tmp_path / "storage")
    storage.ensure()
    return storage


def upload_meta() -> UploadedFile:
    return UploadedFile(
        file_id=ID,
        display_name="people.csv",
        size_bytes=12,
        file_format=FileFormat.CSV,
        created_at=NOW,
        expires_at=NOW + timedelta(minutes=120),
    )


def job() -> Job:
    return Job(
        job_id=ID,
        kind=JobKind.ENCRYPT,
        status=JobStatus.COMPLETED,
        created_at=NOW,
        file_expires_at=NOW + timedelta(minutes=120),
        key_expires_at=NOW + timedelta(minutes=60),
        source_name="people.csv",
        output_name="people.pguard",
        file_format=FileFormat.CSV,
        rows=3,
        columns=8,
        risk_before=92,
        risk_after=26,
        risk_before_level=RiskLevel.CRITICAL,
        risk_after_level=RiskLevel.MEDIUM,
    )


def test_upload_round_trip(tmp_path: Path) -> None:
    files = LocalFileRepository(layout(tmp_path))
    files.save_upload(upload_meta(), b"a,b\n1,2\n")
    assert files.get_upload(ID) == upload_meta()
    assert files.read_upload(ID) == b"a,b\n1,2\n"
    assert [item.file_id for item in files.list_uploads()] == [ID]


def test_expire_upload_keeps_tombstone(tmp_path: Path) -> None:
    files = LocalFileRepository(layout(tmp_path))
    files.save_upload(upload_meta(), b"data")
    files.expire_upload(ID)
    assert files.read_upload(ID) is None
    meta = files.get_upload(ID)
    assert meta is not None
    assert meta.expired is True


def test_delete_upload_removes_everything(tmp_path: Path) -> None:
    files = LocalFileRepository(layout(tmp_path))
    files.save_upload(upload_meta(), b"data")
    files.delete_upload(ID)
    assert files.get_upload(ID) is None
    assert files.read_upload(ID) is None


def test_outputs_round_trip_and_delete(tmp_path: Path) -> None:
    files = LocalFileRepository(layout(tmp_path))
    files.save_output(ID, OutputKind.ENCRYPTED, b"token")
    files.save_output(ID, OutputKind.AUDIT, b"{}")
    assert files.read_output(ID, OutputKind.ENCRYPTED) == b"token"
    files.delete_outputs(ID)
    assert files.read_output(ID, OutputKind.ENCRYPTED) is None
    assert files.read_output(ID, OutputKind.AUDIT) is None


def test_job_round_trip(tmp_path: Path) -> None:
    jobs = LocalJobRepository(layout(tmp_path))
    jobs.save(job())
    assert jobs.get(ID) == job()
    assert [item.job_id for item in jobs.list_jobs()] == [ID]
    jobs.delete(ID)
    assert jobs.get(ID) is None


def test_key_round_trip_and_delete(tmp_path: Path) -> None:
    keys = LocalKeyRepository(layout(tmp_path))
    keys.save(ID, b"secret-key\n")
    assert keys.read(ID) == b"secret-key\n"
    keys.delete(ID)
    assert keys.read(ID) is None


def test_invalid_identifiers_never_touch_the_filesystem(tmp_path: Path) -> None:
    storage = layout(tmp_path)
    outside = tmp_path / "secret.json"
    outside.write_text("{}")
    bad_ids = ["../secret", "..\\secret", "a" * 31, "A" * 32, "a/b", ""]
    files = LocalFileRepository(storage)
    jobs = LocalJobRepository(storage)
    keys = LocalKeyRepository(storage)
    for bad in bad_ids:
        assert files.get_upload(bad) is None
        assert files.read_upload(bad) is None
        assert files.read_output(bad, OutputKind.AUDIT) is None
        assert jobs.get(bad) is None
        assert keys.read(bad) is None
        files.delete_upload(bad)
        jobs.delete(bad)
        keys.delete(bad)
    assert outside.exists()
