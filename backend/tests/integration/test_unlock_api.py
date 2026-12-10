import io
import logging

import pytest
from fastapi.testclient import TestClient

from tests.authenticator import SoftAuthenticator, unb64url
from tests.conftest import FakeClock

PASSWORD = "correct horse battery"


# --- Helpers ---
def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def register(
    client: TestClient,
    device: SoftAuthenticator,
    token: str | None = None,
    *,
    platform_only: bool = True,
) -> dict:
    headers = bearer(token) if token else {}
    ceremony = client.post(
        "/api/v1/vault/passkeys/options", json={"platform_only": platform_only}, headers=headers
    ).json()
    response = client.post(
        "/api/v1/vault/passkeys",
        json={
            "challenge_id": ceremony["challenge_id"],
            "credential": device.register(ceremony["options"]),
            "label": "Windows Hello",
        },
        headers=headers,
    )
    return {"status": response.status_code, "body": response.json()}


def unlock(client: TestClient, device: SoftAuthenticator) -> dict:
    ceremony = client.post("/api/v1/vault/unlock/options").json()
    response = client.post(
        "/api/v1/vault/unlock",
        json={
            "challenge_id": ceremony["challenge_id"],
            "credential": device.sign_in(ceremony["options"]),
        },
    )
    return {"status": response.status_code, "body": response.json(), "ceremony": ceremony}


def encrypt_sample(client: TestClient, data: bytes, name: str = "sample.csv") -> dict:
    file_id = client.post("/api/v1/files/upload", files={"file": (name, data)}).json()["file_id"]
    response = client.post(f"/api/v1/files/{file_id}/process-encrypt", json={})
    assert response.status_code == 200, response.text
    return dict(response.json())


@pytest.fixture
def device() -> SoftAuthenticator:
    return SoftAuthenticator()


@pytest.fixture
def token(client: TestClient, device: SoftAuthenticator) -> str:
    registered = register(client, device)
    assert registered["status"] == 200, registered
    return str(registered["body"]["token"])


# --- Status and locking ---
def test_status_starts_unconfigured_and_locked(client: TestClient) -> None:
    body = client.get("/api/v1/vault").json()
    assert body == {
        "configured": False,
        "passkeys": 0,
        "password": False,
        "unlocked": False,
        "expires_at": None,
    }


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("get", "/api/v1/history"),
        ("get", f"/api/v1/history/{'a' * 32}/key"),
        ("delete", f"/api/v1/history/{'a' * 32}"),
    ],
)
def test_history_is_locked_without_a_session(client: TestClient, method: str, path: str) -> None:
    for headers in ({}, bearer("not-a-real-token"), {"Authorization": "Basic abc"}):
        response = client.request(method, path, headers=headers)
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "vault_locked"


# --- Device unlock ---
def test_device_unlock_registers_and_unlocks(
    client: TestClient, device: SoftAuthenticator, token: str
) -> None:
    status = client.get("/api/v1/vault", headers=bearer(token)).json()
    assert status["configured"] is True
    assert status["passkeys"] == 1
    assert status["unlocked"] is True
    unlocked = unlock(client, device)
    assert unlocked["status"] == 200
    options = unlocked["ceremony"]["options"]
    assert options["userVerification"] == "required"
    assert [unb64url(item["id"]) for item in options["allowCredentials"]] == [device.credential_id]
    assert (
        client.get("/api/v1/history", headers=bearer(unlocked["body"]["token"])).status_code == 200
    )


def test_registration_requires_the_device_to_verify_the_user(client: TestClient) -> None:
    lazy = SoftAuthenticator(verifies_user=False)
    registered = register(client, lazy)
    assert registered["status"] == 401
    assert registered["body"]["error"]["code"] == "unlock_failed"
    assert client.get("/api/v1/vault").json()["configured"] is False


def test_registration_options_ask_for_this_device(client: TestClient) -> None:
    options = client.post("/api/v1/vault/passkeys/options", json={}).json()["options"]
    selection = options["authenticatorSelection"]
    assert selection["authenticatorAttachment"] == "platform"
    assert selection["userVerification"] == "required"
    assert options["rp"]["id"] == "localhost"
    roaming = client.post("/api/v1/vault/passkeys/options", json={"platform_only": False}).json()[
        "options"
    ]
    assert "authenticatorAttachment" not in roaming["authenticatorSelection"]


def test_a_second_device_needs_an_unlocked_session(client: TestClient, token: str) -> None:
    phone = SoftAuthenticator()
    refused = client.post("/api/v1/vault/passkeys/options", json={})
    assert refused.status_code == 401
    added = register(client, phone, token)
    assert added["status"] == 200
    assert client.get("/api/v1/vault").json()["passkeys"] == 2
    assert unlock(client, phone)["status"] == 200


@pytest.mark.parametrize(
    "tamper",
    ["wrong origin", "wrong rp", "no user verification", "unknown device", "replayed challenge"],
)
def test_bad_unlock_attempts_are_refused(
    client: TestClient, device: SoftAuthenticator, token: str, tamper: str
) -> None:
    assert token
    ceremony = client.post("/api/v1/vault/unlock/options").json()
    if tamper == "wrong origin":
        device.origin = "http://evil.localhost:5173"
    elif tamper == "wrong rp":
        device.rp_id = "example.com"
    elif tamper == "no user verification":
        device.verifies_user = False
    elif tamper == "unknown device":
        device = SoftAuthenticator()
    credential = device.sign_in(ceremony["options"])
    body = {"challenge_id": ceremony["challenge_id"], "credential": credential}
    if tamper == "replayed challenge":
        assert client.post("/api/v1/vault/unlock", json=body).status_code == 200
    response = client.post("/api/v1/vault/unlock", json=body)
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unlock_failed"
    assert "token" not in response.json()


def test_cloned_authenticators_are_detected(
    client: TestClient, device: SoftAuthenticator, token: str
) -> None:
    assert token
    assert unlock(client, device)["status"] == 200
    device.sign_count = 0
    assert unlock(client, device)["status"] == 401


def test_unlock_without_any_device_says_so(client: TestClient) -> None:
    response = client.post("/api/v1/vault/unlock/options")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "unlock_not_set_up"


# --- Sessions ---
def test_sessions_expire_and_can_be_locked(
    client: TestClient, clock: FakeClock, token: str
) -> None:
    assert client.get("/api/v1/history", headers=bearer(token)).status_code == 200
    clock.advance(minutes=11)
    assert client.get("/api/v1/history", headers=bearer(token)).status_code == 401
    other = client.post(
        "/api/v1/vault/password", json={"password": PASSWORD}, headers=bearer(token)
    )
    assert other.status_code == 401
    fresh = client.post("/api/v1/vault/unlock/options")
    assert fresh.status_code == 200
    second = unlock(client, SoftAuthenticator())
    assert second["status"] == 401


def test_lock_ends_the_session(client: TestClient, token: str) -> None:
    assert client.post("/api/v1/vault/lock", headers=bearer(token)).status_code == 204
    assert client.get("/api/v1/history", headers=bearer(token)).status_code == 401


# --- Password fallback ---
def test_password_fallback_sets_up_and_unlocks(client: TestClient) -> None:
    created = client.post("/api/v1/vault/password", json={"password": PASSWORD})
    assert created.status_code == 200
    assert client.get("/api/v1/vault").json()["password"] is True
    taken = client.post("/api/v1/vault/password", json={"password": "someone else 123"})
    assert taken.status_code == 401
    unlocked = client.post("/api/v1/vault/unlock/password", json={"password": PASSWORD})
    assert unlocked.status_code == 200
    token = unlocked.json()["token"]
    changed = client.post(
        "/api/v1/vault/password", json={"password": "a new passphrase"}, headers=bearer(token)
    )
    assert changed.status_code == 200
    old = client.post("/api/v1/vault/unlock/password", json={"password": PASSWORD})
    assert old.status_code == 401


@pytest.mark.parametrize("password", ["short", "x" * 129])
def test_weak_passwords_are_refused(client: TestClient, password: str) -> None:
    response = client.post("/api/v1/vault/password", json={"password": password})
    assert response.status_code == 422
    assert client.get("/api/v1/vault").json()["password"] is False


def test_password_guessing_is_throttled(client: TestClient, clock: FakeClock) -> None:
    client.post("/api/v1/vault/password", json={"password": PASSWORD})
    codes = [
        client.post("/api/v1/vault/unlock/password", json={"password": f"guess {n}"}).status_code
        for n in range(5)
    ]
    assert codes == [401] * 5
    blocked = client.post("/api/v1/vault/unlock/password", json={"password": PASSWORD})
    assert blocked.status_code == 429
    clock.advance(minutes=6)
    assert (
        client.post("/api/v1/vault/unlock/password", json={"password": PASSWORD}).status_code == 200
    )


# --- History ---
def test_history_lists_encryptions_and_returns_saved_keys(
    client: TestClient, token: str, sample_csv_bytes: bytes, sample_xlsx_bytes: bytes
) -> None:
    first = encrypt_sample(client, sample_csv_bytes)
    second = encrypt_sample(client, sample_xlsx_bytes, "sample.xlsx")
    fresh_key = client.get(first["downloads"]["key"]["url"]).content
    entries = client.get("/api/v1/history", headers=bearer(token)).json()["entries"]
    assert {entry["entry_id"] for entry in entries} == {first["job_id"], second["job_id"]}
    entry = next(item for item in entries if item["entry_id"] == first["job_id"])
    assert entry["source_name"] == "sample.csv"
    assert entry["output_name"] == "sample.encrypted.csv"
    assert entry["keys"] == first["keys"]
    assert entry["encrypted_columns"] == first["encrypted_columns"]
    assert {item["method"] for item in entry["treatments"]} == {"fernet"}
    assert entry["risk_after"]["level"] == "low"
    saved = client.get(entry["key_url"], headers=bearer(token))
    assert saved.status_code == 200
    assert saved.content == fresh_key
    assert saved.headers["content-disposition"] == 'attachment; filename="sample.key"'
    assert saved.headers["cache-control"] == "no-store"


def test_saved_keys_outlive_the_job(
    client: TestClient, clock: FakeClock, sample_csv_bytes: bytes
) -> None:
    job = encrypt_sample(client, sample_csv_bytes)
    protected = client.get(job["downloads"]["protected"]["url"]).content
    clock.advance(days=400)
    client.app.state.container.cleanup.sweep()  # type: ignore[attr-defined]
    assert client.get(job["downloads"]["key"]["url"]).status_code in {404, 410}
    token = register(client, SoftAuthenticator())["body"]["token"]
    response = client.post(
        "/api/v1/decrypt",
        files={"file": ("sample.encrypted.csv", protected)},
        data={"use_saved_key": "true"},
        headers=bearer(token),
    )
    assert response.status_code == 200, response.text
    assert response.json()["decrypted_cells"] == 21


def test_saved_keys_open_files_that_mix_ciphers(
    client: TestClient, token: str, sample_csv_bytes: bytes
) -> None:
    file_id = client.post(
        "/api/v1/files/upload", files={"file": ("sample.csv", sample_csv_bytes)}
    ).json()["file_id"]
    policy = [
        {"column": "name", "method": "monoalphabetic"},
        {"column": "cnic", "method": "rsa"},
        {"column": "phone", "method": "saes"},
        {"column": "email", "method": "vigenere"},
    ]
    job = client.post(f"/api/v1/files/{file_id}/process-encrypt", json={"policy": policy}).json()
    protected = client.get(job["downloads"]["protected"]["url"]).content
    entries = client.get("/api/v1/history", headers=bearer(token)).json()["entries"]
    entry = next(item for item in entries if item["entry_id"] == job["job_id"])
    assert [key["algorithm"] for key in entry["keys"]] == [
        "fernet",
        "rsa",
        "saes",
        "vigenere",
        "monoalphabetic",
    ]
    response = client.post(
        "/api/v1/decrypt",
        files={"file": ("sample.encrypted.csv", protected)},
        data={"use_saved_key": "true"},
        headers=bearer(token),
    )
    assert response.status_code == 200, response.text
    assert response.json()["decrypted_cells"] == 21


def test_saved_key_decryption_needs_unlock_and_a_match(
    client: TestClient, token: str, sample_csv_bytes: bytes
) -> None:
    job = encrypt_sample(client, sample_csv_bytes)
    protected = client.get(job["downloads"]["protected"]["url"]).content
    files = {"file": ("sample.encrypted.csv", protected)}
    locked = client.post("/api/v1/decrypt", files=files, data={"use_saved_key": "true"})
    assert locked.status_code == 401
    assert (
        client.delete(f"/api/v1/history/{job['job_id']}", headers=bearer(token)).status_code == 204
    )
    missing = client.post(
        "/api/v1/decrypt", files=files, data={"use_saved_key": "true"}, headers=bearer(token)
    )
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "saved_key_not_found"
    gone = client.get(f"/api/v1/history/{job['job_id']}/key", headers=bearer(token))
    assert gone.status_code == 404
    assert gone.json()["error"]["code"] == "history_entry_not_found"


def test_unlock_secrets_never_reach_logs_or_responses(
    client: TestClient, sample_csv_bytes: bytes
) -> None:
    records = io.StringIO()
    handler = logging.StreamHandler(records)
    root = logging.getLogger()
    root.addHandler(handler)
    previous = root.level
    root.setLevel(logging.DEBUG)
    try:
        setup = client.post("/api/v1/vault/password", json={"password": PASSWORD}).json()
        client.post("/api/v1/vault/unlock/password", json={"password": "wrong guess 1"})
        job = encrypt_sample(client, sample_csv_bytes)
        key = client.get(job["downloads"]["key"]["url"]).content.strip().decode()
        listing = client.get("/api/v1/history", headers=bearer(setup["token"])).text
    finally:
        root.removeHandler(handler)
        root.setLevel(previous)
    logged = records.getvalue()
    for secret in (PASSWORD, "wrong guess 1", setup["token"], key):
        assert secret not in logged
    assert key not in listing
