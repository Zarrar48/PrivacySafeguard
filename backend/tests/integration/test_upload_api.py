from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.api.deps import build_container
from app.core.config import Settings
from app.main import create_app
from tests.conftest import FakeClock


def upload(
    client: TestClient, name: str, data: bytes, sheet: str | None = None
) -> tuple[int, dict]:
    form = {"sheet": sheet} if sheet else None
    response = client.post("/api/v1/files/upload", files={"file": (name, data)}, data=form)
    return response.status_code, response.json()


def test_health(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": "1.0.0", "mode": "local"}
    assert response.headers["x-request-id"]
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["cache-control"] == "no-store"


def test_upload_csv(client: TestClient, sample_csv_bytes: bytes) -> None:
    status, body = upload(client, "sample.csv", sample_csv_bytes)
    assert status == 201
    assert body["filename"] == "sample.csv"
    assert body["format"] == "csv"
    assert body["row_count"] == 3
    assert body["column_count"] == 8
    assert body["sheets"] == []
    assert body["preview"]["columns"][0] == "name"
    assert body["preview"]["rows"][0][1] == "35202-1234567-1"
    assert {column["name"]: column["dtype"] for column in body["columns"]}["age"] == "integer"
    assert len(body["file_id"]) == 32


def test_upload_xlsx_lists_sheets(client: TestClient, sample_xlsx_bytes: bytes) -> None:
    status, body = upload(client, "sample.xlsx", sample_xlsx_bytes)
    assert status == 201
    assert [sheet["name"] for sheet in body["sheets"]] == ["Students", "Notes"]
    assert body["selected_sheet"] == "Students"
    assert body["row_count"] == 3


def test_upload_unknown_sheet_is_rejected(client: TestClient, sample_xlsx_bytes: bytes) -> None:
    status, body = upload(client, "sample.xlsx", sample_xlsx_bytes, sheet="Nope")
    assert status == 422
    assert body["error"]["code"] == "invalid_file"


def test_upload_xls(client: TestClient) -> None:
    data = (Path(__file__).resolve().parents[1] / "fixtures" / "sample.xls").read_bytes()
    status, body = upload(client, "legacy.xls", data)
    assert status == 201
    assert body["format"] == "xls"
    assert body["row_count"] == 3


@pytest.mark.parametrize("name", ["notes.pdf", "macro.xlsm", "archive.zip", "noextension"])
def test_upload_rejects_unsupported_types(client: TestClient, name: str) -> None:
    status, body = upload(client, name, b"a,b\n1,2\n")
    assert status == 415
    assert body["error"]["code"] == "unsupported_file_type"


def test_upload_rejects_disguised_files(client: TestClient) -> None:
    status, body = upload(client, "fake.xlsx", b"a,b\n1,2\n")
    assert status == 422
    assert body["error"]["code"] == "invalid_file"


def test_upload_rejects_oversized_files(tmp_path: Path) -> None:
    settings = Settings(_env_file=None, storage_dir=tmp_path / "s", max_upload_mb=1)  # type: ignore[call-arg]
    payload = b"a\n" + b"1\n" * (600 * 1024)
    with TestClient(create_app(settings, build_container(settings))) as small:
        status, body = upload(small, "big.csv", payload)
    assert status == 413
    assert body["error"]["code"] == "file_too_large"


def test_error_envelope_never_echoes_input(client: TestClient) -> None:
    secret_name = "35202-1234567-1.exe"
    status, body = upload(client, secret_name, b"x")
    assert status == 415
    assert set(body["error"]) == {"code", "message", "request_id"}
    assert "35202" not in str(body)


def test_request_id_is_honoured_when_valid(client: TestClient) -> None:
    response = client.get("/health", headers={"X-Request-ID": "trace-12345678"})
    assert response.headers["x-request-id"] == "trace-12345678"
    other = client.get("/health", headers={"X-Request-ID": "bad id with spaces"})
    assert other.headers["x-request-id"] != "bad id with spaces"


def test_preview_sheet_and_limit(client: TestClient, sample_xlsx_bytes: bytes) -> None:
    _, created = upload(client, "sample.xlsx", sample_xlsx_bytes)
    response = client.get(f"/api/v1/files/{created['file_id']}/preview", params={"limit": 2})
    assert response.status_code == 200
    assert len(response.json()["preview"]["rows"]) == 2


def test_preview_unknown_and_malformed_ids(client: TestClient) -> None:
    for file_id in ["f" * 32, "../../etc/passwd", "short"]:
        response = client.get(f"/api/v1/files/{file_id}/preview")
        assert response.status_code == 404
        assert response.json()["error"]["code"] in {"file_not_found", "not_found"}


def test_upload_expires_and_returns_410(
    client: TestClient, sample_csv_bytes: bytes, clock: FakeClock
) -> None:
    _, created = upload(client, "sample.csv", sample_csv_bytes)
    clock.advance(minutes=121)
    response = client.get(f"/api/v1/files/{created['file_id']}/preview")
    assert response.status_code == 410
    assert response.json()["error"]["code"] == "expired"


def test_delete_upload(client: TestClient, sample_csv_bytes: bytes) -> None:
    _, created = upload(client, "sample.csv", sample_csv_bytes)
    assert client.delete(f"/api/v1/files/{created['file_id']}").status_code == 204
    assert client.get(f"/api/v1/files/{created['file_id']}/preview").status_code == 404
    assert client.delete(f"/api/v1/files/{created['file_id']}").status_code == 404


def test_uploaded_original_is_stored_under_generated_name(
    client: TestClient, settings: Settings, sample_csv_bytes: bytes
) -> None:
    _, created = upload(client, "../../evil name.csv", sample_csv_bytes)
    names = sorted(path.name for path in (settings.storage_dir / "uploads").iterdir())
    assert names == [f"{created['file_id']}.bin", f"{created['file_id']}.json"]
    assert created["filename"] == "evil name.csv"


def test_unknown_route_uses_envelope(client: TestClient) -> None:
    response = client.get("/api/v1/nothing")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
    assert client.put("/health").json()["error"]["code"] == "method_not_allowed"
