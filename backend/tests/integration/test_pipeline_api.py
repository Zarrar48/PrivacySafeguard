import csv
import hashlib
import io
import json
import logging
import re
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
    assert response.status_code == 201, response.text
    return str(response.json()["file_id"])


def process(client: TestClient, data: bytes, name: str = "sample.csv", **body: object) -> dict:
    file_id = upload(client, data, name)
    response = client.post(f"/api/v1/files/{file_id}/process-encrypt", json=body)
    assert response.status_code == 200, response.text
    return {**response.json(), "file_id": file_id}


def fetch(client: TestClient, job: dict) -> tuple[bytes, bytes, dict]:
    base = f"/api/v1/jobs/{job['job_id']}"
    protected = client.get(f"{base}/protected").content
    key = client.get(f"{base}/key").content
    audit = client.get(f"{base}/audit").json()
    return protected, key, audit


def decrypt(
    client: TestClient,
    protected: bytes,
    key: bytes,
    *,
    name: str = "sample.encrypted.csv",
    as_text: bool = False,
):
    if as_text:
        return client.post(
            "/api/v1/decrypt", files={"file": (name, protected)}, data={"key": key.decode().strip()}
        )
    return client.post(
        "/api/v1/decrypt", files={"file": (name, protected), "key_file": ("sample.key", key)}
    )


def rows_of(data: bytes, delimiter: str = ",") -> list[list[str]]:
    return list(csv.reader(io.StringIO(data.decode("utf-8-sig")), delimiter=delimiter))


def cell_values(data: bytes) -> set[str]:
    return {cell for row in rows_of(data)[1:] for cell in row if len(cell) >= 4}


def key_secrets(key_file: bytes) -> list[str]:
    return [str(item["key"]) for item in json.loads(key_file)["keys"]]


def fernet_key_id(job: dict) -> str:
    return next(str(key["key_id"]) for key in job["keys"] if key["algorithm"] == "fernet")


TOKEN = re.compile(r"^PG1\.[0-9a-f]{12}\.[A-Za-z0-9_-]+=*$")
SENSITIVE_COLUMNS = ["name", "cnic", "phone", "email", "age", "city", "salary"]
MIXED_POLICY = [
    {"column": "name", "method": "monoalphabetic"},
    {"column": "cnic", "method": "rsa"},
    {"column": "phone", "method": "saes"},
    {"column": "email", "method": "vigenere"},
]


# --- Process and encrypt ---
def test_process_encrypt_returns_downloads_and_risk(
    client: TestClient, sample_csv_bytes: bytes
) -> None:
    job = process(client, sample_csv_bytes)
    assert job["status"] == "completed"
    assert job["rows_processed"] == 3
    assert job["format"] == "csv"
    assert job["risk_before"]["score"] >= 76
    assert job["risk_after"]["score"] <= 25
    assert job["encrypted_columns"] == SENSITIVE_COLUMNS
    assert job["key_saved"] is True
    assert [key["algorithm"] for key in job["keys"]] == ["fernet"]
    assert re.fullmatch(r"[0-9a-f]{12}", fernet_key_id(job))
    assert job["downloads"]["protected"]["filename"] == "sample.encrypted.csv"
    assert job["downloads"]["key"]["filename"] == "sample.key"
    assert job["downloads"]["audit"]["filename"] == "sample.audit.json"
    key_file = client.get(job["downloads"]["key"]["url"]).content
    assert job["downloads"]["key"]["size_bytes"] == len(key_file)
    assert TOKEN.fullmatch(job["protected_preview"]["rows"][0][0])
    assert len(job["policy_applied"]) == 8


def test_downloads_have_safe_headers(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    for kind, name, media in [
        ("protected", "sample.encrypted.csv", "text/csv"),
        ("key", "sample.key", "application/json"),
        ("audit", "sample.audit.json", "application/json"),
    ]:
        response = client.get(f"/api/v1/jobs/{job['job_id']}/{kind}")
        assert response.status_code == 200
        assert response.headers["content-disposition"] == f'attachment; filename="{name}"'
        assert response.headers["content-type"].startswith(media)
        assert response.headers["cache-control"] == "no-store"
        assert response.headers["x-content-type-options"] == "nosniff"


def test_only_chosen_columns_change_and_the_rest_is_preserved(
    client: TestClient, sample_csv_bytes: bytes
) -> None:
    job = process(client, sample_csv_bytes)
    protected, key, audit = fetch(client, job)
    original, changed = rows_of(sample_csv_bytes), rows_of(protected)
    assert changed[0] == original[0]
    assert len(changed) == len(original)
    header = original[0]
    for before, after in zip(original[1:], changed[1:], strict=True):
        for column, old, new in zip(header, before, after, strict=True):
            if column in SENSITIVE_COLUMNS and old:
                assert TOKEN.fullmatch(new), column
                assert fernet_key_id(job) in new
            else:
                assert new == old, column
    assert key.endswith(b"\n")
    key_file = json.loads(key)
    assert key_file["format"] == "privacyguard-keys"
    assert [item["algorithm"] for item in key_file["keys"]] == ["fernet"]
    Fernet(key_file["keys"][0]["key"])
    assert audit["schema_version"] == 3
    assert audit["output"]["sha256"] == hashlib.sha256(protected).hexdigest()
    assert audit["output"]["filename"] == "sample.encrypted.csv"
    assert [item["key_id"] for item in audit["encryption"]["keys"]] == [fernet_key_id(job)]
    assert audit["encryption"]["keys"][0]["algorithm"] == "fernet"
    assert audit["encryption"]["encrypted_columns"] == SENSITIVE_COLUMNS
    assert audit["app"] == {"name": "PrivacyGuard", "version": "1.0.0"}


def test_original_upload_is_deleted_after_processing(
    client: TestClient, settings: Settings, sample_csv_bytes: bytes
) -> None:
    job = process(client, sample_csv_bytes)
    assert list((settings.storage_dir / "uploads").iterdir()) == []
    again = client.post(f"/api/v1/files/{job['file_id']}/process-encrypt", json={})
    assert again.status_code == 404
    assert not (settings.storage_dir / "keys").exists()
    assert (settings.storage_dir / "vault" / "vault.sqlite3").exists()


def test_storage_never_holds_plaintext(
    client: TestClient, settings: Settings, sample_csv_bytes: bytes
) -> None:
    job = process(client, sample_csv_bytes, policy=MIXED_POLICY)
    key = client.get(f"/api/v1/jobs/{job['job_id']}/key").content
    secrets = [secret.encode() for secret in key_secrets(key)]
    for path in settings.storage_dir.rglob("*"):
        if path.is_file():
            content = path.read_bytes()
            for value in (b"35202-1234567-1", b"ahmad@example.com", *secrets):
                assert value not in content, path.name


# --- Round trip ---
def test_round_trip_with_key_file_restores_the_original(
    client: TestClient, sample_csv_bytes: bytes
) -> None:
    job = process(client, sample_csv_bytes)
    protected, key, _ = fetch(client, job)
    response = decrypt(client, protected, key)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["format"] == "csv"
    assert body["filename"] == "sample.decrypted.csv"
    assert body["row_count"] == 3
    assert body["decrypted_columns"] == SENSITIVE_COLUMNS
    assert body["decrypted_cells"] == 21
    assert body["preview"]["rows"] == rows_of(sample_csv_bytes)[1:]
    download = client.get(body["download"]["url"])
    assert download.status_code == 200
    assert download.headers["content-disposition"] == 'attachment; filename="sample.decrypted.csv"'
    assert rows_of(download.content) == rows_of(sample_csv_bytes)
    assert client.get(body["download"]["url"]).status_code == 410


def test_round_trip_with_pasted_key(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    protected, key, _ = fetch(client, job)
    assert decrypt(client, protected, key, as_text=True).status_code == 200
    bare = key_secrets(key)[0].encode()
    assert decrypt(client, protected, bare, as_text=True).status_code == 200


def test_round_trip_with_every_cipher_in_one_file(
    client: TestClient, sample_csv_bytes: bytes
) -> None:
    job = process(client, sample_csv_bytes, policy=MIXED_POLICY)
    assert [key["algorithm"] for key in job["keys"]] == [
        "fernet",
        "rsa",
        "saes",
        "vigenere",
        "monoalphabetic",
    ]
    applied = {item["column"]: item["method"] for item in job["policy_applied"]}
    assert applied["cnic"] == "rsa"
    protected, key, audit = fetch(client, job)
    header, first = rows_of(protected)[0], rows_of(protected)[1]
    row = dict(zip(header, first, strict=True))
    assert row["name"].startswith("PGM.")
    assert row["cnic"].startswith("PGR.")
    assert row["phone"].startswith("PGS.")
    assert row["email"].startswith("PGV.")
    assert row["age"].startswith("PG1.")
    assert row["department"] == "AI"
    assert len(key_secrets(key)) == 5
    assert len(audit["encryption"]["keys"]) == 5
    for as_text in (False, True):
        body = decrypt(client, protected, key, as_text=as_text).json()
        assert body["decrypted_cells"] == 21
        assert rows_of(client.get(body["download"]["url"]).content) == rows_of(sample_csv_bytes)


def test_one_bare_key_cannot_open_a_file_that_needs_several(
    client: TestClient, sample_csv_bytes: bytes
) -> None:
    job = process(client, sample_csv_bytes, policy=MIXED_POLICY)
    protected, key, _ = fetch(client, job)
    for secret in key_secrets(key):
        response = decrypt(client, protected, secret.encode(), as_text=True)
        error = response.json()["error"]
        assert (error["code"], error["message"]) == tuple(GENERIC_FAILURE.values())


@pytest.mark.parametrize("method", ["rsa", "saes", "vigenere", "monoalphabetic"])
def test_a_single_cipher_file_opens_with_its_bare_key(
    client: TestClient, sample_csv_bytes: bytes, method: str
) -> None:
    policy = [{"column": column, "method": method} for column in SENSITIVE_COLUMNS]
    job = process(client, sample_csv_bytes, policy=policy)
    protected, key, _ = fetch(client, job)
    [secret] = key_secrets(key)
    body = decrypt(client, protected, secret.encode(), as_text=True).json()
    assert rows_of(client.get(body["download"]["url"]).content) == rows_of(sample_csv_bytes)


@pytest.mark.parametrize("extra_sheet_state", ["visible", "hidden", "veryHidden"])
def test_protected_download_contains_only_the_analyzed_sheet(
    client: TestClient, sample_xlsx_bytes: bytes, extra_sheet_state: str
) -> None:
    workbook = load_workbook(io.BytesIO(sample_xlsx_bytes))
    extra = workbook.create_sheet("Unreviewed", 0)
    extra.append(["name", "cnic"])
    extra.append(["Synthetic Person", "35202-1234567-1"])
    extra.sheet_state = extra_sheet_state
    buffer = io.BytesIO()
    workbook.save(buffer)
    job = process(client, buffer.getvalue(), "sample.xlsx", sheet="Students")
    response = client.get(job["downloads"]["protected"]["url"])
    assert response.status_code == 200
    protected = load_workbook(io.BytesIO(response.content))
    assert protected.sheetnames == ["Students"]
    assert protected["Students"].sheet_state == "visible"
    assert TOKEN.fullmatch(str(protected["Students"]["A2"].value))


def test_xlsx_round_trip_keeps_selected_sheet_and_types(
    client: TestClient, sample_xlsx_bytes: bytes
) -> None:
    job = process(client, sample_xlsx_bytes, "sample.xlsx", sheet="Students")
    assert job["downloads"]["protected"]["filename"] == "sample.encrypted.xlsx"
    protected, key, _ = fetch(client, job)
    encrypted_book = load_workbook(io.BytesIO(protected))
    original_book = load_workbook(io.BytesIO(sample_xlsx_bytes))
    assert encrypted_book.sheetnames == ["Students"]
    assert TOKEN.fullmatch(str(encrypted_book["Students"]["A2"].value))
    body = decrypt(client, protected, key, name="sample.encrypted.xlsx").json()
    assert body["format"] == "xlsx"
    assert body["filename"] == "sample.decrypted.xlsx"
    restored = load_workbook(io.BytesIO(client.get(body["download"]["url"]).content))
    assert restored.sheetnames == ["Students"]
    expected = list(original_book["Students"].iter_rows(values_only=True))
    assert list(restored["Students"].iter_rows(values_only=True)) == expected


def test_xlsx_with_classical_and_rsa_ciphers_restores_types(
    client: TestClient, sample_xlsx_bytes: bytes
) -> None:
    sheet = load_workbook(io.BytesIO(sample_xlsx_bytes))["Students"]
    columns = next(sheet.iter_rows(max_row=1, values_only=True))
    methods = ["monoalphabetic", "vigenere", "saes", "rsa"]
    policy = [
        {"column": str(column), "method": methods[index % len(methods)]}
        for index, column in enumerate(columns)
    ]
    job = process(client, sample_xlsx_bytes, "sample.xlsx", sheet="Students", policy=policy)
    protected, key, _ = fetch(client, job)
    body = decrypt(client, protected, key, name="sample.encrypted.xlsx").json()
    restored = load_workbook(io.BytesIO(client.get(body["download"]["url"]).content))
    original = load_workbook(io.BytesIO(sample_xlsx_bytes))
    expected = list(original["Students"].iter_rows(values_only=True))
    assert list(restored["Students"].iter_rows(values_only=True)) == expected


def test_legacy_xls_is_written_back_as_xlsx(client: TestClient) -> None:
    data = (Path(__file__).resolve().parents[1] / "fixtures" / "sample.xls").read_bytes()
    job = process(client, data, "legacy.xls")
    assert job["format"] == "xlsx"
    assert job["downloads"]["protected"]["filename"] == "legacy.encrypted.xlsx"
    protected, key, _ = fetch(client, job)
    body = decrypt(client, protected, key, name="legacy.encrypted.xlsx").json()
    assert body["format"] == "xlsx"
    assert body["filename"] == "legacy.decrypted.xlsx"


@pytest.mark.parametrize(("name", "delimiter"), [("people.tsv", "\t"), ("people.txt", "|")])
def test_text_files_keep_their_layout(client: TestClient, name: str, delimiter: str) -> None:
    rows = [["name", "cnic", "team"], ["Ayesha Khan", "35202-1234567-1", "Blue"]]
    rows.append(["Bilal Ahmed", "42101-7654321-3", "Green"])
    data = "\n".join(delimiter.join(row) for row in rows).encode() + b"\n"
    job = process(client, data, name)
    protected, key, _ = fetch(client, job)
    assert job["downloads"]["protected"]["filename"] == name.replace(".", ".encrypted.")
    changed = rows_of(protected, delimiter)
    assert changed[0] == rows[0]
    assert [row[2] for row in changed[1:]] == ["Blue", "Green"]
    assert all(TOKEN.fullmatch(row[1]) for row in changed[1:])
    body = decrypt(client, protected, key, name=name.replace(".", ".encrypted.")).json()
    restored = client.get(body["download"]["url"]).content
    assert rows_of(restored, delimiter) == rows


def test_formula_like_values_are_kept_or_restored_exactly(client: TestClient) -> None:
    data = b"name,phone,notes\n=HYPERLINK(1),+92 301 1234567,=1+1\nSara Ahmed,+92 333 7654321,ok\n"
    job = process(
        client,
        data,
        "formulas.csv",
        policy=[{"column": "phone", "method": "saes"}, {"column": "name", "method": "rsa"}],
    )
    protected, key, audit = fetch(client, job)
    changed = rows_of(protected)
    assert changed[1][0].startswith("PGR.")
    assert changed[1][1].startswith("PGS.")
    assert changed[1][2] == "=1+1"
    assert audit["controls"]["formula_cells_neutralized"] == 0
    body = decrypt(client, protected, key, name="formulas.encrypted.csv").json()
    restored = rows_of(client.get(body["download"]["url"]).content)
    assert restored == rows_of(data)


def test_jobs_without_encrypted_columns_have_no_key(
    client: TestClient, sample_csv_bytes: bytes
) -> None:
    policy = [{"column": column, "method": "none"} for column in SENSITIVE_COLUMNS]
    job = process(client, sample_csv_bytes, policy=policy)
    assert job["encrypted_columns"] == []
    assert job["keys"] == []
    assert job["key_saved"] is False
    assert job["downloads"]["key"] is None
    response = client.get(f"/api/v1/jobs/{job['job_id']}/key")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "no_key"


# --- Failure handling ---
def failure_cases(protected: bytes, key: bytes) -> dict[str, tuple[bytes, bytes]]:
    text = protected.decode("utf-8-sig")
    token = rows_of(protected)[1][1]
    tampered = token[:-12] + ("A" if token[-12] != "A" else "B") + token[-11:]
    return {
        "wrong key": (protected, Fernet.generate_key() + b"\n"),
        "tampered cell": (text.replace(token, tampered).encode(), key),
        "short key": (protected, b"abc"),
        "key with junk": (protected, b"!" * 44),
        "key of wrong shape": (protected, b"a" * 200),
    }


def test_every_failure_looks_identical(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    protected, key, _ = fetch(client, job)
    outcomes = set()
    for payload, supplied_key in failure_cases(protected, key).values():
        response = decrypt(client, payload, supplied_key)
        assert response.status_code == 400
        error = response.json()["error"]
        outcomes.add((error["code"], error["message"]))
    assert outcomes == {(GENERIC_FAILURE["code"], GENERIC_FAILURE["message"])}


def test_files_without_encrypted_cells_are_reported(
    client: TestClient, sample_csv_bytes: bytes
) -> None:
    response = decrypt(client, sample_csv_bytes, Fernet.generate_key(), name="sample.csv")
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "nothing_to_decrypt"
    empty = decrypt(client, b"", Fernet.generate_key(), name="empty.csv")
    assert empty.status_code == 422
    old = decrypt(client, b"PGUARD1\ngAAAA", Fernet.generate_key(), name="old.pguard")
    assert old.status_code == 415


def test_failures_do_not_echo_input_or_keys(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    protected, key, _ = fetch(client, job)
    wrong = Fernet.generate_key()
    response = decrypt(client, protected, wrong + b"\n")
    assert wrong.decode() not in response.text
    for secret in key_secrets(key):
        assert secret not in response.text
    assert set(response.json()["error"]) == {"code", "message", "request_id"}


def test_decrypt_requires_a_key(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    protected, _, _ = fetch(client, job)
    response = client.post("/api/v1/decrypt", files={"file": ("sample.encrypted.csv", protected)})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


def test_oversized_decrypt_upload_is_rejected(make_client: ClientFactory) -> None:
    client = make_client(max_decrypt_mb=1)
    response = client.post(
        "/api/v1/decrypt",
        files={"file": ("big.csv", b"x" * (1024 * 1024 + 10))},
        data={"key": "a" * 43 + "="},
    )
    assert response.status_code == 413


# --- Leaks ---
def test_nothing_sensitive_reaches_logs_or_audit(
    client: TestClient, sample_csv_bytes: bytes, log_records: list[str]
) -> None:
    job = process(client, sample_csv_bytes)
    protected, key, audit = fetch(client, job)
    decrypt(client, protected, key)
    decrypt(client, protected, Fernet.generate_key())
    client.get("/api/v1/jobs/" + "0" * 32 + "/key")
    sensitive = cell_values(sample_csv_bytes) | set(key_secrets(key))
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
    for secret in key_secrets(client.get(job["downloads"]["key"]["url"]).content):
        assert secret not in response.text
        assert secret not in client.get(f"/api/v1/jobs/{job['job_id']}").text


# --- Jobs, expiry and purge ---
def test_job_status(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    body = client.get(f"/api/v1/jobs/{job['job_id']}").json()
    assert body["kind"] == "encrypt"
    assert body["risk_before"]["level"] in {"high", "critical"}
    assert body["risk_after"]["level"] == "low"
    assert body["output_name"] == "sample.encrypted.csv"
    assert body["key_ids"] == [key["key_id"] for key in job["keys"]]
    assert "key_expires_at" not in body


def test_unknown_jobs_are_404(client: TestClient) -> None:
    for path in ["", "/protected", "/key", "/audit", "/decrypted"]:
        response = client.get(f"/api/v1/jobs/{'0' * 32}{path}")
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "job_not_found"


def test_key_link_lives_as_long_as_the_files(
    client: TestClient, sample_csv_bytes: bytes, clock: FakeClock
) -> None:
    job = process(client, sample_csv_bytes)
    base = f"/api/v1/jobs/{job['job_id']}"
    clock.advance(minutes=119)
    assert client.get(f"{base}/key").status_code == 200
    assert client.get(f"{base}/key").status_code == 200
    clock.advance(minutes=2)
    assert client.get(f"{base}/key").status_code == 410
    assert client.get(f"{base}/protected").status_code == 410
    assert client.get(base).status_code == 410


def test_sweep_removes_expired_files_but_keeps_saved_keys(
    client: TestClient, settings: Settings, sample_csv_bytes: bytes, clock: FakeClock
) -> None:
    job = process(client, sample_csv_bytes)
    upload(client, sample_csv_bytes)
    container: Container = client.app.state.container  # type: ignore[attr-defined]
    clock.advance(minutes=121)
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
    assert [entry.entry_id for entry in container.history._history.list_entries()] == [
        job["job_id"]
    ]


def test_purge_removes_files_but_keeps_the_saved_key(
    client: TestClient, settings: Settings, sample_csv_bytes: bytes
) -> None:
    job = process(client, sample_csv_bytes)
    assert client.delete(f"/api/v1/jobs/{job['job_id']}").status_code == 204
    assert client.get(f"/api/v1/jobs/{job['job_id']}").status_code == 404
    for folder in ("outputs", "jobs"):
        assert list((settings.storage_dir / folder).iterdir()) == []
    assert client.delete(f"/api/v1/jobs/{job['job_id']}").status_code == 404
    container: Container = client.app.state.container  # type: ignore[attr-defined]
    assert container.history._history.get(job["job_id"]) is not None


def test_decrypt_job_is_not_an_encrypt_job(client: TestClient, sample_csv_bytes: bytes) -> None:
    job = process(client, sample_csv_bytes)
    protected, key, _ = fetch(client, job)
    decrypted = decrypt(client, protected, key).json()
    assert client.get(f"/api/v1/jobs/{decrypted['job_id']}/key").status_code == 404
    assert client.get(f"/api/v1/jobs/{job['job_id']}/decrypted").status_code == 404
