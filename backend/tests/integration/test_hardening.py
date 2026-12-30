import re
from collections.abc import Callable, Iterator
from pathlib import Path
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from app.api.deps import build_container
from app.api.rate_limit import SlidingWindowLimiter
from app.core.config import Settings
from app.infrastructure.detection import HybridEntityDetector
from app.main import create_app
from tests.conftest import FakeClock

ClientFactory = Callable[..., TestClient]
REQUIRED_PATHS = {
    ("get", "/health"),
    ("post", "/api/v1/files/upload"),
    ("post", "/api/v1/files/{file_id}/process-encrypt"),
    ("get", "/api/v1/jobs/{job_id}/protected"),
    ("get", "/api/v1/jobs/{job_id}/key"),
    ("get", "/api/v1/jobs/{job_id}/audit"),
    ("post", "/api/v1/decrypt"),
    ("get", "/api/v1/files/{file_id}/preview"),
    ("post", "/api/v1/files/{file_id}/analyze"),
    ("post", "/api/v1/files/{file_id}/protect-preview"),
    ("get", "/api/v1/jobs/{job_id}"),
    ("get", "/api/v1/jobs/{job_id}/decrypted"),
    ("delete", "/api/v1/files/{file_id}"),
    ("delete", "/api/v1/jobs/{job_id}"),
    ("get", "/api/v1/vault"),
    ("post", "/api/v1/vault/passkeys/options"),
    ("post", "/api/v1/vault/passkeys"),
    ("post", "/api/v1/vault/unlock/options"),
    ("post", "/api/v1/vault/unlock"),
    ("post", "/api/v1/vault/password"),
    ("post", "/api/v1/vault/unlock/password"),
    ("post", "/api/v1/vault/lock"),
    ("get", "/api/v1/history"),
    ("get", "/api/v1/history/{entry_id}/key"),
    ("delete", "/api/v1/history/{entry_id}"),
}


@pytest.fixture
def make_client(
    tmp_path: Path, clock: FakeClock, detector: HybridEntityDetector
) -> Iterator[ClientFactory]:
    opened: list[TestClient] = []

    def factory(**overrides: object) -> TestClient:
        client_address = overrides.pop("client_address", ("10.0.0.1", 50000))
        settings = Settings(_env_file=None, storage_dir=tmp_path / "hard", **overrides)  # type: ignore[arg-type]
        container = build_container(settings, clock=clock, detector=detector)
        test_client = TestClient(
            create_app(settings, container),
            client=client_address,  # type: ignore[arg-type]
            raise_server_exceptions=False,
        )
        test_client.__enter__()
        opened.append(test_client)
        return test_client

    yield factory
    for item in opened:
        item.__exit__(None, None, None)


# --- Rate limiting ---
def test_limiter_counts_per_client_in_a_sliding_window() -> None:
    moment = [0.0]
    limiter = SlidingWindowLimiter(2, window_seconds=60, now=lambda: moment[0])
    assert limiter.allow("a")
    assert limiter.allow("a")
    assert not limiter.allow("a")
    assert limiter.allow("b")
    moment[0] = 59.9
    assert not limiter.allow("a")
    moment[0] = 60.1
    assert limiter.allow("a")


def test_limiter_forgets_idle_clients(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.api.rate_limit.MAX_TRACKED_CLIENTS", 5)
    moment = [0.0]
    limiter = SlidingWindowLimiter(1, window_seconds=10, now=lambda: moment[0])
    for index in range(5):
        limiter.allow(f"client-{index}")
    moment[0] = 100.0
    limiter.allow("fresh")
    assert set(limiter._hits) == {"fresh"}


def test_uploads_and_decrypts_are_rate_limited(
    make_client: ClientFactory, sample_csv_bytes: bytes, clock: FakeClock
) -> None:
    client = make_client(rate_limit_per_minute=3)
    files = {"file": ("sample.csv", sample_csv_bytes)}
    assert [client.post("/api/v1/files/upload", files=files).status_code for _ in range(3)] == [
        201,
        201,
        201,
    ]
    blocked = client.post("/api/v1/files/upload", files=files)
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "rate_limited"
    decrypt = client.post("/api/v1/decrypt", files={"file": ("a.csv", b"x")}, data={"key": "k"})
    assert decrypt.status_code == 429
    assert client.get("/health").status_code == 200
    clock.advance(seconds=61)
    assert client.post("/api/v1/files/upload", files=files).status_code == 201


def test_each_client_address_has_its_own_budget(
    make_client: ClientFactory, sample_csv_bytes: bytes
) -> None:
    files = {"file": ("sample.csv", sample_csv_bytes)}
    first = make_client(rate_limit_per_minute=1)
    assert first.post("/api/v1/files/upload", files=files).status_code == 201
    assert first.post("/api/v1/files/upload", files=files).status_code == 429


@pytest.mark.parametrize(
    ("method", "path", "service_name", "service_method"),
    [
        ("GET", "/files/{file_id}/preview", "uploads", "preview"),
        ("POST", "/files/{file_id}/analyze", "analysis", "analyze"),
        ("POST", "/files/{file_id}/protect-preview", "protect_preview", "preview"),
        ("POST", "/files/{file_id}/process-encrypt", "process", "process"),
        ("GET", "/history", "history", "entries"),
        ("GET", "/history/{file_id}/key", "history", "key"),
        ("DELETE", "/history/{file_id}", "history", "delete"),
    ],
)
def test_rate_limited_routes_do_not_invoke_services(
    make_client: ClientFactory,
    sample_csv_bytes: bytes,
    monkeypatch: pytest.MonkeyPatch,
    method: str,
    path: str,
    service_name: str,
    service_method: str,
) -> None:
    client = make_client(rate_limit_per_minute=1)
    uploaded = client.post("/api/v1/files/upload", files={"file": ("sample.csv", sample_csv_bytes)})
    assert uploaded.status_code == 201
    container = client.app.state.container  # type: ignore[attr-defined]
    service = getattr(container, service_name)
    invoke = Mock(side_effect=AssertionError("A rate-limited request reached the service."))
    monkeypatch.setattr(service, service_method, invoke)

    response = client.request(method, "/api/v1" + path.format(file_id=uploaded.json()["file_id"]))

    assert response.status_code == 429
    assert response.headers["x-request-id"]
    assert response.json() == {
        "error": {
            "code": "rate_limited",
            "message": "Too many requests. Please wait a moment and try again.",
            "request_id": response.headers["x-request-id"],
        }
    }
    invoke.assert_not_called()


# --- Body size ---
def test_declared_oversized_bodies_are_rejected_early(make_client: ClientFactory) -> None:
    client = make_client(max_upload_mb=1)
    response = client.post(
        "/api/v1/files/upload", files={"file": ("big.csv", b"a\n" * (2 * 1024 * 1024))}
    )
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "file_too_large"
    assert response.headers["x-request-id"]


def test_chunked_oversized_bodies_are_rejected(make_client: ClientFactory) -> None:
    client = make_client(max_upload_mb=1)

    def chunks() -> Iterator[bytes]:
        yield (
            b'--zz\r\nContent-Disposition: form-data; name="file"; filename="a.csv"\r\n'
            b"Content-Type: text/csv\r\n\r\n"
        )
        for _ in range(40):
            yield b"x" * 65536
        yield b"\r\n--zz--\r\n"

    response = client.post(
        "/api/v1/files/upload",
        content=chunks(),
        headers={"Content-Type": "multipart/form-data; boundary=zz"},
    )
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "file_too_large"


# --- Headers, CORS, errors ---
def test_security_headers_are_on_every_response(client: TestClient) -> None:
    for response in (client.get("/health"), client.get("/missing"), client.put("/health")):
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["referrer-policy"] == "no-referrer"
        assert response.headers["x-frame-options"] == "DENY"
        assert "frame-ancestors 'none'" in response.headers["content-security-policy"]
        assert response.headers["x-request-id"]


def test_cors_allows_only_configured_origins(client: TestClient) -> None:
    allowed = client.options(
        "/api/v1/files/upload",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"},
    )
    assert allowed.headers["access-control-allow-origin"] == "http://localhost:5173"
    denied = client.options(
        "/api/v1/files/upload",
        headers={"Origin": "http://evil.example", "Access-Control-Request-Method": "POST"},
    )
    assert "access-control-allow-origin" not in denied.headers
    simple = client.get("/health", headers={"Origin": "http://evil.example"})
    assert "access-control-allow-origin" not in simple.headers


def test_unexpected_errors_use_the_generic_envelope(make_client: ClientFactory) -> None:
    client = make_client()

    async def boom() -> None:
        raise RuntimeError("35202-1234567-1 leaked")

    client.app.add_api_route("/boom", boom)  # type: ignore[attr-defined]
    response = client.get("/boom")
    assert response.status_code == 500
    body = response.json()
    assert body["error"]["code"] == "internal_error"
    assert "35202" not in response.text
    assert "leaked" not in response.text
    assert response.headers["x-request-id"] == body["error"]["request_id"]
    assert response.headers["x-content-type-options"] == "nosniff"


# --- Documentation ---
def test_openapi_lists_every_required_endpoint(client: TestClient) -> None:
    schema = client.get("/openapi.json").json()
    found = {(method, path) for path, item in schema["paths"].items() for method in item}
    assert found >= REQUIRED_PATHS
    assert schema["info"]["title"] == "PrivacyGuard API"


def test_swagger_ui_is_served_without_any_remote_assets(client: TestClient) -> None:
    page = client.get("/docs")
    assert page.status_code == 200
    assert "'unsafe-inline'" in page.headers["content-security-policy"]
    hosts = re.findall(r"(?:src|href)=[\"'](https?://[^\"']+)", page.text)
    assert hosts == []
    for asset in ("swagger-ui-bundle.js", "swagger-ui.css", "favicon.png"):
        assert client.get(f"/docs-assets/{asset}").status_code == 200
    assert client.get("/redoc").status_code == 404
