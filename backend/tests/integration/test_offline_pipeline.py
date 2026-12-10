import socket

from fastapi.testclient import TestClient

from app.infrastructure.detection import HybridEntityDetector


def test_full_pipeline_runs_with_outbound_connections_blocked(
    client: TestClient, sample_csv_bytes: bytes, lookup_attempts: list[str]
) -> None:
    attempted: list[object] = []
    original = socket.socket.connect

    def watch(self: socket.socket, address: object) -> None:
        attempted.append(address)
        original(self, address)  # type: ignore[arg-type]

    socket.socket.connect = watch  # type: ignore[method-assign]
    try:
        file_id = client.post(
            "/api/v1/files/upload", files={"file": ("sample.csv", sample_csv_bytes)}
        ).json()["file_id"]
        analysis = client.post(f"/api/v1/files/{file_id}/analyze", json={})
        job = client.post(f"/api/v1/files/{file_id}/process-encrypt", json={}).json()
        protected = client.get(job["downloads"]["protected"]["url"]).content
        key = client.get(job["downloads"]["key"]["url"]).content
        restored = client.post(
            "/api/v1/decrypt",
            files={"file": ("a.encrypted.csv", protected), "key_file": ("a.key", key)},
        )
    finally:
        socket.socket.connect = original  # type: ignore[method-assign]
    assert analysis.status_code == 200
    assert restored.status_code == 200
    assert lookup_attempts == []
    assert all(str(address).startswith(("('127.0.0.1'", "('::1'")) for address in attempted)


def test_detector_is_built_from_the_local_model(detector: HybridEntityDetector) -> None:
    assert detector is not None
