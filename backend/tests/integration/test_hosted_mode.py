import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.api.deps import Container, build_container
from app.core.config import Settings
from app.domain.ports import HistoryRepository
from app.infrastructure.detection import HybridEntityDetector
from app.infrastructure.storage.layout import StorageLayout
from app.infrastructure.storage.vault import SqliteHistoryRepository, VaultDatabase
from app.main import create_app
from tests.conftest import FakeClock


# --- Helpers ---
def open_client(
    tmp_path: Path, clock: FakeClock, detector: HybridEntityDetector, *, hosted: bool
) -> TestClient:
    settings = Settings(_env_file=None, storage_dir=tmp_path / "store", hosted=hosted)  # type: ignore[call-arg]
    container = build_container(settings, clock=clock, detector=detector)
    return TestClient(create_app(settings, container))


@pytest.fixture
def hosted(
    tmp_path: Path, clock: FakeClock, detector: HybridEntityDetector
) -> Iterator[TestClient]:
    with open_client(tmp_path, clock, detector, hosted=True) as client:
        yield client


def encrypt(client: TestClient, data: bytes) -> dict:
    upload = client.post("/api/v1/files/upload", files={"file": ("sample.csv", data)})
    assert upload.status_code == 201, upload.text
    file_id = upload.json()["file_id"]
    response = client.post(f"/api/v1/files/{file_id}/process-encrypt", json={})
    assert response.status_code == 200, response.text
    return dict(response.json())


def download(client: TestClient, job: dict, kind: str) -> bytes:
    return client.get(f"/api/v1/jobs/{job['job_id']}/{kind}").content


# --- Hosted mode ---
def test_health_reports_the_mode(hosted: TestClient) -> None:
    assert hosted.get("/health").json()["mode"] == "hosted"


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("get", "/api/v1/vault"),
        ("post", "/api/v1/vault/unlock/password"),
        ("get", "/api/v1/history"),
        ("delete", "/api/v1/history/abc"),
    ],
)
def test_hosted_server_has_no_key_history(hosted: TestClient, method: str, path: str) -> None:
    assert getattr(hosted, method)(path).status_code in {404, 405}


def history_of(client: TestClient) -> HistoryRepository:
    container: Container = client.app.state.container  # type: ignore[attr-defined]
    return SqliteHistoryRepository(
        VaultDatabase(StorageLayout(container.settings.storage_dir).vault)
    )


def test_hosted_server_keeps_keys_only_while_the_job_lives(
    hosted: TestClient, clock: FakeClock, sample_csv_bytes: bytes
) -> None:
    job = encrypt(hosted, sample_csv_bytes)
    assert job["keys"]
    assert job["key_saved"] is False
    audit = json.loads(download(hosted, job, "audit"))
    assert audit["encryption"]["key_saved_to_history"] is False
    assert json.loads(download(hosted, job, "key"))["keys"]
    assert history_of(hosted).read_keys(job["job_id"]) is not None
    clock.advance(minutes=121)
    hosted.app.state.container.cleanup.sweep()  # type: ignore[attr-defined]
    assert history_of(hosted).read_keys(job["job_id"]) is None


def test_hosted_purge_deletes_the_keys(hosted: TestClient, sample_csv_bytes: bytes) -> None:
    job = encrypt(hosted, sample_csv_bytes)
    assert hosted.delete(f"/api/v1/jobs/{job['job_id']}").status_code == 204
    assert history_of(hosted).read_keys(job["job_id"]) is None


def test_hosted_server_refuses_saved_key_decrypt(
    hosted: TestClient, sample_csv_bytes: bytes
) -> None:
    job = encrypt(hosted, sample_csv_bytes)
    response = hosted.post(
        "/api/v1/decrypt",
        files={"file": ("sample.encrypted.csv", download(hosted, job, "protected"))},
        data={"use_saved_key": "true"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


def test_local_server_still_saves_keys(
    tmp_path: Path, clock: FakeClock, detector: HybridEntityDetector, sample_csv_bytes: bytes
) -> None:
    with open_client(tmp_path, clock, detector, hosted=False) as client:
        assert client.get("/health").json()["mode"] == "local"
        job = encrypt(client, sample_csv_bytes)
        assert job["key_saved"] is True
        assert client.get("/api/v1/vault").status_code == 200
        assert client.delete(f"/api/v1/jobs/{job['job_id']}").status_code == 204
        assert history_of(client).read_keys(job["job_id"]) is not None


# --- Merged key files ---
def test_a_large_merged_key_file_decrypts(hosted: TestClient, sample_csv_bytes: bytes) -> None:
    job = encrypt(hosted, sample_csv_bytes)
    key = json.loads(download(hosted, job, "key"))
    key["keys"] = key["keys"] * 400
    merged = json.dumps(key).encode()
    assert len(merged) > 16_384
    response = hosted.post(
        "/api/v1/decrypt",
        files={
            "file": ("sample.encrypted.csv", download(hosted, job, "protected")),
            "key_file": ("all.key", merged),
        },
    )
    assert response.status_code == 200, response.text
    assert response.json()["decrypted_columns"]
