import csv
import hashlib
import io
import json
import logging
from collections.abc import Callable, Iterator
from pathlib import Path

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app.api.deps import Container, build_container
from app.core.config import Settings
from app.infrastructure.detection import HybridEntityDetector
from app.main import create_app
from tests.conftest import FakeClock

GENERIC_FAILURE = {
    "code": "decryption_failed",
    "message": "Decryption failed. Check the file and the key and try again.",
}
ClientFactory = Callable[..., TestClient]


# --- Helpers ---
class ListHandler(logging.Handler):
    def __init__(self) -> None:
        super().__init__(logging.DEBUG)
        self.messages: list[str] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.messages.append(record.getMessage())


@pytest.fixture
def log_records(client: TestClient) -> Iterator[list[str]]:
    handler = ListHandler()
    root = logging.getLogger()
    previous = root.level
    root.setLevel(logging.DEBUG)
    root.addHandler(handler)
    yield handler.messages
    root.removeHandler(handler)
    root.setLevel(previous)


@pytest.fixture
def make_client(
    tmp_path: Path, clock: FakeClock, detector: HybridEntityDetector
) -> Iterator[ClientFactory]:
    opened: list[TestClient] = []

    def factory(**overrides: object) -> TestClient:
        settings = Settings(_env_file=None, storage_dir=tmp_path / "custom", **overrides)  # type: ignore[arg-type]
        container = build_container(settings, clock=clock, detector=detector)
        test_client = TestClient(create_app(settings, container))
        test_client.__enter__()
        opened.append(test_client)
        return test_client

    yield factory
    for item in opened:
        item.__exit__(None, None, None)


def upload(client: TestClient, data: bytes, name: str = "sample.csv") -> str:
    response = client.post("/api/v1/files/upload", files={"file": (name, data)})
    assert response.status_code == 201
    return str(response.json()["file_id"])


def process(client: TestClient, data: bytes, name: str = "sample.csv", **body: object) -> dict:
    file_id = upload(client, data, name)
    response = client.post(f"/api/v1/files/{file_id}/process-encrypt", json=body)
    assert response.status_code == 200, response.text
    return {**response.json(), "file_id": file_id}


def fetch(client: TestClient, job: dict) -> tuple[bytes, bytes, dict]:
    base = f"/api/v1/jobs/{job['job_id']}"
    encrypted = client.get(f"{base}/encrypted").content
    key = client.get(f"{base}/key").content
    audit = client.get(f"{base}/audit").json()
    return encrypted, key, audit


def decrypt(client: TestClient, encrypted: bytes, key: bytes, *, as_text: bool = False):
    if as_text:
        return client.post(
            "/api/v1/decrypt",
            files={"file": ("sample.pguard", encrypted)},
            data={"key": key.decode().strip()},
        )
    return client.post(
        "/api/v1/decrypt",
        files={"file": ("sample.pguard", encrypted), "key_file": ("sample.key", key)},
    )


def cell_values(data: bytes) -> set[str]:
    rows = list(csv.reader(io.StringIO(data.decode("utf-8-sig"))))[1:]
    return {cell for row in rows for cell in row if len(cell) >= 4}


# --- Process and encrypt ---
def test_process_encrypt_returns_downloads_and_risk(
    client: TestClient, sample_csv_bytes: bytes
) -> None:
    job = process(client, sample_csv_bytes)
    assert job["status"] == "completed"
    assert job["rows_processed"] == 3
    assert job["risk_before"]["score"] >= 76
    assert job["risk_after"]["score"] <= 50
    assert job["downloads"]["encrypted"]["filename"] == "sample.pguard"
    assert job["downloads"]["key"]["filename"] == "sample.key"
    assert job["downloads"]["audit"]["filename"] == "sample.audit.json"
    assert job["downloads"]["key"]["size_bytes"] == 45
    assert job["key_expires_at"] < job["file_expires_at"]
    assert job["protected_preview"]["rows"][0][0] == "USER_001"
    assert len(job["policy_applied"]) == 8


def test_downloads_have_safe_headers(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    for kind, name in [
        ("encrypted", "sample.pguard"),
        ("key", "sample.key"),
        ("audit", "sample.audit.json"),
    ]:
        response = client.get(f"/api/v1/jobs/{job['job_id']}/{kind}")
        assert response.status_code == 200
        assert response.headers["content-disposition"] == f'attachment; filename="{name}"'
        assert response.headers["cache-control"] == "no-store"
        assert response.headers["x-content-type-options"] == "nosniff"


def test_artifact_formats(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    encrypted, key, audit = fetch(client, job)
    assert encrypted.startswith(b"PGUARD1\n")
    assert key.endswith(b"\n")
    assert len(key.strip()) == 44
    Fernet(key.strip())
    assert audit["encryption"]["payload_sha256"] == hashlib.sha256(encrypted).hexdigest()
    assert audit["schema_version"] == 1
    assert audit["app"] == {"name": "PrivacyGuard", "version": "1.0.0"}


def test_original_upload_is_deleted_after_processing(
    client: TestClient, settings: Settings, sample_csv_bytes: bytes
) -> None:
    job = process(client, sample_csv_bytes)
    assert list((settings.storage_dir / "uploads").iterdir()) == []
    again = client.post(f"/api/v1/files/{job['file_id']}/process-encrypt", json={})
    assert again.status_code == 404
    assert sorted(path.suffix for path in (settings.storage_dir / "keys").iterdir()) == [".key"]


def test_storage_never_holds_plaintext(
    client: TestClient, settings: Settings, sample_csv_bytes: bytes
) -> None:
    process(client, sample_csv_bytes)
    for path in settings.storage_dir.rglob("*"):
        if path.is_file():
            content = path.read_bytes()
            for value in (b"35202-1234567-1", b"ahmad@example.com", b"Ahmad Ibrahim"):
                assert value not in content, path.name


# --- Round trip ---
def test_round_trip_with_key_file(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    encrypted, key, _ = fetch(client, job)
    response = decrypt(client, encrypted, key)
    assert response.status_code == 200
    body = response.json()
    assert body["format"] == "csv"
    assert body["filename"] == "sample.csv"
    assert body["row_count"] == 3
    assert body["columns"][0] == "name"
    assert body["preview"]["rows"][0][:3] == ["USER_001", "35202-*******-*", "'+92 3** *******"]
    download = client.get(body["download"]["url"])
    assert download.status_code == 200
    assert download.headers["content-disposition"] == 'attachment; filename="sample.csv"'
    rows = list(csv.reader(io.StringIO(download.content.decode("utf-8-sig"))))
    assert rows[0][0] == "name"
    assert rows[1][0] == "USER_001"
    assert client.get(body["download"]["url"]).status_code == 410


def test_round_trip_with_pasted_key(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    encrypted, key, _ = fetch(client, job)
    assert decrypt(client, encrypted, key, as_text=True).status_code == 200


def test_decrypted_output_contains_no_raw_values(
    client: TestClient, sample_csv_bytes: bytes
) -> None:
    job = process(client, sample_csv_bytes)
    encrypted, key, _ = fetch(client, job)
    body = decrypt(client, encrypted, key).json()
    restored = client.get(body["download"]["url"]).content
    assert not cell_values(restored) & cell_values(sample_csv_bytes)


def test_xlsx_round_trip_keeps_the_sheet(client: TestClient, sample_xlsx_bytes: bytes) -> None:
    job = process(client, sample_xlsx_bytes, "sample.xlsx", sheet="Students")
    encrypted, key, _ = fetch(client, job)
    body = decrypt(client, encrypted, key).json()
    assert body["format"] == "xlsx"
    assert body["filename"] == "sample.xlsx"
    workbook = load_workbook(io.BytesIO(client.get(body["download"]["url"]).content))
    assert workbook.sheetnames == ["Students"]
    assert workbook["Students"]["A2"].value == "USER_001"


def test_legacy_xls_is_written_back_as_xlsx(client: TestClient) -> None:
    data = (Path(__file__).resolve().parents[1] / "fixtures" / "sample.xls").read_bytes()
    job = process(client, data, "legacy.xls")
    encrypted, key, _ = fetch(client, job)
    body = decrypt(client, encrypted, key).json()
    assert body["format"] == "xlsx"
    assert body["filename"] == "legacy.xlsx"


def test_formula_cells_are_neutralized(client: TestClient) -> None:
    data = b"name,notes\nAli Khan,=1+1\nSara Ahmed,@SUM(A1)\nHira Noor,fine\n"
    job = process(client, data, "formulas.csv")
    encrypted, key, audit = fetch(client, job)
    assert audit["controls"]["formula_cells_neutralized"] == 2
    body = decrypt(client, encrypted, key).json()
    restored = client.get(body["download"]["url"]).content.decode("utf-8-sig")
    assert "'=1+1" in restored
    assert "'@SUM(A1)" in restored


# --- Failure handling ---
def failure_cases(encrypted: bytes, key: bytes) -> dict[str, tuple[bytes, bytes]]:
    flipped = bytearray(encrypted)
    flipped[len(flipped) // 2] ^= 0x01
    return {
        "wrong key": (encrypted, Fernet.generate_key() + b"\n"),
        "tampered": (bytes(flipped), key),
        "truncated": (encrypted[: len(encrypted) // 2], key),
        "wrong magic": (b"PGUARD9\n" + encrypted[8:], key),
        "empty file": (b"", key),
        "text file": (b"just some text", key),
        "short key": (encrypted, b"abc"),
        "key with junk": (encrypted, b"!" * 44),
        "key of wrong shape": (encrypted, b"a" * 200),
    }


def test_every_failure_looks_identical(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    encrypted, key, _ = fetch(client, job)
    outcomes = set()
    for payload, supplied_key in failure_cases(encrypted, key).values():
        response = decrypt(client, payload, supplied_key)
        assert response.status_code == 400
        error = response.json()["error"]
        outcomes.add((error["code"], error["message"]))
    assert outcomes == {(GENERIC_FAILURE["code"], GENERIC_FAILURE["message"])}


def test_failures_do_not_echo_input_or_keys(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    encrypted, key, _ = fetch(client, job)
    wrong = Fernet.generate_key()
    response = decrypt(client, encrypted, wrong + b"\n")
    assert wrong.decode() not in response.text
    assert key.strip().decode() not in response.text
    assert set(response.json()["error"]) == {"code", "message", "request_id"}


def test_decrypt_requires_a_key(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    encrypted, _, _ = fetch(client, job)
    response = client.post("/api/v1/decrypt", files={"file": ("a.pguard", encrypted)})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


def test_oversized_pguard_is_rejected(make_client: ClientFactory, sample_csv_bytes: bytes) -> None:
    client = make_client(max_upload_mb=1)
    response = client.post(
        "/api/v1/decrypt",
        files={"file": ("big.pguard", b"x" * (1024 * 1024 + 10))},
        data={"key": "a" * 43 + "="},
    )
    assert response.status_code == 413


# --- Leaks ---
def test_nothing_sensitive_reaches_logs_or_audit(
    client: TestClient, sample_csv_bytes: bytes, log_records: list[str]
) -> None:
    job = process(client, sample_csv_bytes)
    encrypted, key, audit = fetch(client, job)
    decrypt(client, encrypted, key)
    decrypt(client, encrypted, Fernet.generate_key())
    client.get("/api/v1/jobs/" + "0" * 32 + "/key")
    sensitive = cell_values(sample_csv_bytes) | {key.strip().decode()}
    audit_text = json.dumps(audit)
    joined = "\n".join(log_records)
    assert log_records
    for value in sensitive:
        assert value not in joined, "log leak"
        assert value not in audit_text, "audit leak"
    assert "gAAAA" not in joined


def test_key_never_appears_in_any_json_response(
    client: TestClient, sample_csv_bytes: bytes
) -> None:
    file_id = upload(client, sample_csv_bytes)
    response = client.post(f"/api/v1/files/{file_id}/process-encrypt", json={})
    job = response.json()
    key = client.get(job["downloads"]["key"]["url"]).content.strip().decode()
    assert key not in response.text
    assert key not in client.get(f"/api/v1/jobs/{job['job_id']}").text


# --- Jobs, expiry and purge ---
def test_job_status(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    body = client.get(f"/api/v1/jobs/{job['job_id']}").json()
    assert body["kind"] == "encrypt"
    assert body["risk_before"]["level"] in {"high", "critical"}
    assert body["risk_after"]["level"] in {"low", "medium"}
    assert body["output_name"] == "sample.pguard"


def test_unknown_jobs_are_404(client: TestClient) -> None:
    for path in ["", "/encrypted", "/key", "/audit", "/decrypted"]:
        response = client.get(f"/api/v1/jobs/{'0' * 32}{path}")
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "job_not_found"


def test_key_expires_before_the_file(
    client: TestClient, sample_csv_bytes: bytes, clock: FakeClock
) -> None:
    job = process(client, sample_csv_bytes)
    base = f"/api/v1/jobs/{job['job_id']}"
    clock.advance(minutes=61)
    expired_key = client.get(f"{base}/key")
    assert expired_key.status_code == 410
    assert expired_key.json()["error"]["code"] == "expired"
    assert client.get(f"{base}/encrypted").status_code == 200
    clock.advance(minutes=60)
    assert client.get(f"{base}/encrypted").status_code == 410
    assert client.get(base).status_code == 410


def test_sweep_removes_expired_material(
    client: TestClient, settings: Settings, sample_csv_bytes: bytes, clock: FakeClock
) -> None:
    job = process(client, sample_csv_bytes)
    upload(client, sample_csv_bytes)
    container: Container = client.app.state.container  # type: ignore[attr-defined]
    clock.advance(minutes=61)
    report = container.cleanup.sweep()
    assert report.expired_keys == 1
    assert list((settings.storage_dir / "keys").iterdir()) == []
    assert list((settings.storage_dir / "outputs").iterdir()) != []
    clock.advance(minutes=60)
    report = container.cleanup.sweep()
    assert report.expired_jobs == 1
    assert report.expired_uploads == 1
    assert list((settings.storage_dir / "outputs").iterdir()) == []
    assert client.get(f"/api/v1/jobs/{job['job_id']}").status_code == 410
    clock.advance(hours=25)
    container.cleanup.sweep()
    assert client.get(f"/api/v1/jobs/{job['job_id']}").status_code == 404
    assert list((settings.storage_dir / "jobs").iterdir()) == []
    assert list((settings.storage_dir / "uploads").iterdir()) == []


def test_purge_removes_everything(
    client: TestClient, settings: Settings, sample_csv_bytes: bytes
) -> None:
    job = process(client, sample_csv_bytes)
    assert client.delete(f"/api/v1/jobs/{job['job_id']}").status_code == 204
    assert client.get(f"/api/v1/jobs/{job['job_id']}").status_code == 404
    for folder in ("keys", "outputs", "jobs"):
        assert list((settings.storage_dir / folder).iterdir()) == []
    assert client.delete(f"/api/v1/jobs/{job['job_id']}").status_code == 404


def test_key_can_be_deleted_after_first_download(
    make_client: ClientFactory, sample_csv_bytes: bytes
) -> None:
    client = make_client(key_delete_after_download=True)
    job = process(client, sample_csv_bytes)
    url = f"/api/v1/jobs/{job['job_id']}/key"
    assert client.get(url).status_code == 200
    assert client.get(url).status_code == 410


def test_key_stays_available_by_default(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    url = f"/api/v1/jobs/{job['job_id']}/key"
    assert client.get(url).status_code == 200
    assert client.get(url).status_code == 200


def test_decrypt_job_is_not_an_encrypt_job(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    encrypted, key, _ = fetch(client, job)
    decrypted = decrypt(client, encrypted, key).json()
    assert client.get(f"/api/v1/jobs/{decrypted['job_id']}/key").status_code == 404
    assert client.get(f"/api/v1/jobs/{job['job_id']}/decrypted").status_code == 404
