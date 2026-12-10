import json
import sqlite3
from datetime import UTC, datetime, timedelta
from pathlib import Path

from app.domain.entities import (
    CellKey,
    ColumnTreatment,
    HistoryEntry,
    Job,
    KeyInfo,
    Passkey,
    UploadedFile,
)
from app.domain.enums import FileFormat, JobKind, JobStatus, OutputKind, ProtectionMethod, RiskLevel
from app.infrastructure.storage import (
    LocalFileRepository,
    LocalJobRepository,
    SqliteCredentialStore,
    SqliteHistoryRepository,
    StorageLayout,
    VaultDatabase,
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
        source_name="people.csv",
        output_name="people.encrypted.csv",
        file_format=FileFormat.CSV,
        rows=3,
        columns=8,
        risk_before=92,
        risk_after=26,
        risk_before_level=RiskLevel.CRITICAL,
        risk_after_level=RiskLevel.MEDIUM,
        key_ids=("0123456789ab", "cccccccccccc"),
    )


def keys(key_id: str = "0123456789ab", secret: bytes = b"key") -> tuple[CellKey, ...]:
    return (
        CellKey(ProtectionMethod.FERNET, key_id, secret),
        CellKey(ProtectionMethod.SAES, "d" + key_id[1:], b"a73b"),
    )


def entry(entry_id: str = ID, key_id: str = "0123456789ab") -> HistoryEntry:
    return HistoryEntry(
        entry_id=entry_id,
        created_at=NOW,
        source_name="people.csv",
        output_name="people.encrypted.csv",
        file_format=FileFormat.CSV,
        rows=3,
        columns=8,
        keys=tuple(key.info for key in keys(key_id)),
        treatments=(
            ColumnTreatment("cnic", ProtectionMethod.FERNET),
            ColumnTreatment("email", ProtectionMethod.SAES),
        ),
        risk_before=92,
        risk_after=15,
        risk_before_level=RiskLevel.CRITICAL,
        risk_after_level=RiskLevel.LOW,
    )


def vault(tmp_path: Path) -> VaultDatabase:
    database = VaultDatabase(layout(tmp_path).vault)
    database.ensure()
    return database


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
    files.save_output(ID, OutputKind.PROTECTED, b"name\nPG1.x\n")
    files.save_output(ID, OutputKind.AUDIT, b"{}")
    assert files.read_output(ID, OutputKind.PROTECTED) == b"name\nPG1.x\n"
    files.delete_outputs(ID)
    assert files.read_output(ID, OutputKind.PROTECTED) is None
    assert files.read_output(ID, OutputKind.AUDIT) is None


def test_job_round_trip(tmp_path: Path) -> None:
    jobs = LocalJobRepository(layout(tmp_path))
    jobs.save(job())
    assert jobs.get(ID) == job()
    assert [item.job_id for item in jobs.list_jobs()] == [ID]
    jobs.delete(ID)
    assert jobs.get(ID) is None


def test_jobs_written_before_key_ids_still_load(tmp_path: Path) -> None:
    storage = layout(tmp_path)
    legacy = {
        "job_id": ID,
        "kind": "encrypt",
        "status": "completed",
        "created_at": "2026-11-01T09:00:00+00:00",
        "file_expires_at": "2026-11-01T11:00:00+00:00",
        "key_expires_at": None,
        "source_name": "a.csv",
        "output_name": "a.pguard",
        "file_format": "csv",
        "rows": 1,
        "columns": 1,
        "risk_before": None,
        "risk_after": None,
        "risk_before_level": None,
        "risk_after_level": None,
        "key_downloaded": False,
        "decrypted_downloaded": False,
    }
    (storage.jobs / f"{ID}.json").write_text(json.dumps(legacy))
    loaded = LocalJobRepository(storage).get(ID)
    assert loaded is not None
    assert loaded.key_ids == ()
    legacy["key_id"] = "0123456789ab"
    (storage.jobs / f"{ID}.json").write_text(json.dumps(legacy))
    reloaded = LocalJobRepository(storage).get(ID)
    assert reloaded is not None
    assert reloaded.key_ids == ("0123456789ab",)


# --- Key history ---
def test_history_round_trip_and_newest_first(tmp_path: Path) -> None:
    history = SqliteHistoryRepository(vault(tmp_path))
    older = entry("b" * 32, "bbbbbbbbbbbb")
    history.add(older, keys("bbbbbbbbbbbb", b"older-key"))
    history.add(entry(), keys(secret=b"newer-key"))
    assert history.get(ID) == entry()
    assert [item.entry_id for item in history.list_entries()] == sorted(
        [ID, "b" * 32], reverse=True
    )
    listed = {item.entry_id: item for item in history.list_entries()}
    assert listed[ID].keys == tuple(key.info for key in keys())
    assert history.read_keys(ID) == keys(secret=b"newer-key")
    found = history.keys_by_id(["0123456789ab", "bbbbbbbbbbbb", "ffffffffffff"])
    assert {key_id: key.material for key_id, key in found.items()} == {
        "0123456789ab": b"newer-key",
        "bbbbbbbbbbbb": b"older-key",
    }
    history.delete(ID)
    assert history.get(ID) is None
    assert history.read_keys(ID) is None
    assert history.keys_by_id(["0123456789ab"]) == {}


def test_entries_saved_before_several_keys_still_open(tmp_path: Path) -> None:
    database = vault(tmp_path)
    wrapped = database.wrapper().encrypt(b"legacy-fernet-key")
    treatments = json.dumps(
        [{"column": "cnic", "method": "encrypt"}, {"column": "email", "method": "hash"}]
    )
    with sqlite3.connect(tmp_path / "storage" / "vault" / "vault.sqlite3") as connection:
        connection.execute("DELETE FROM history_keys")
        connection.execute(
            "INSERT INTO history VALUES (?, ?, 'a.csv', 'a.encrypted.csv', 'csv', 1, 2, "
            "'0123456789ab', ?, 90, 10, 'critical', 'low', ?)",
            (ID, NOW.isoformat(), treatments, wrapped),
        )
    database.ensure()
    history = SqliteHistoryRepository(database)
    loaded = history.get(ID)
    assert loaded is not None
    assert loaded.keys == (KeyInfo(ProtectionMethod.FERNET, "0123456789ab"),)
    assert loaded.treatments == (ColumnTreatment("cnic", ProtectionMethod.FERNET),)
    assert history.read_keys(ID) == (
        CellKey(ProtectionMethod.FERNET, "0123456789ab", b"legacy-fernet-key"),
    )


def test_saved_keys_are_wrapped_on_disk(tmp_path: Path) -> None:
    database = vault(tmp_path)
    key = b"Q2rSecretFernetKeyMaterialThatMustNotLeak0000="
    SqliteHistoryRepository(database).add(entry(), keys(secret=key))
    on_disk = (tmp_path / "storage" / "vault" / "vault.sqlite3").read_bytes()
    assert key not in on_disk
    assert (tmp_path / "storage" / "vault" / "master.key").exists()


def test_history_survives_a_new_connection(tmp_path: Path) -> None:
    SqliteHistoryRepository(vault(tmp_path)).add(entry(), keys())
    reopened = SqliteHistoryRepository(vault(tmp_path))
    assert reopened.read_keys(ID) == keys()


# --- Unlock credentials ---
def test_user_handle_is_created_once(tmp_path: Path) -> None:
    store = SqliteCredentialStore(vault(tmp_path))
    handle = store.user_handle()
    assert len(handle) == 32
    assert store.user_handle() == handle


def test_passkeys_round_trip_and_record_use(tmp_path: Path) -> None:
    store = SqliteCredentialStore(vault(tmp_path))
    passkey = Passkey(
        credential_id=b"\x01\x02",
        public_key=b"public",
        sign_count=0,
        transports=("internal",),
        label="Windows Hello",
        created_at=NOW,
    )
    store.add_passkey(passkey)
    assert store.list_passkeys() == [passkey]
    store.record_use(b"\x01\x02", 7, NOW + timedelta(minutes=5))
    used = store.list_passkeys()[0]
    assert used.sign_count == 7
    assert used.last_used_at == NOW + timedelta(minutes=5)


def test_password_hash_is_stored_and_replaced(tmp_path: Path) -> None:
    store = SqliteCredentialStore(vault(tmp_path))
    assert store.password_hash() is None
    store.set_password_hash("scrypt$first")
    store.set_password_hash("scrypt$second")
    assert store.password_hash() == "scrypt$second"


def test_invalid_identifiers_never_touch_the_filesystem(tmp_path: Path) -> None:
    storage = layout(tmp_path)
    outside = tmp_path / "secret.json"
    outside.write_text("{}")
    bad_ids = ["../secret", "..\\secret", "a" * 31, "A" * 32, "a/b", ""]
    files = LocalFileRepository(storage)
    jobs = LocalJobRepository(storage)
    database = VaultDatabase(storage.vault)
    database.ensure()
    history = SqliteHistoryRepository(database)
    for bad in bad_ids:
        assert files.get_upload(bad) is None
        assert files.read_upload(bad) is None
        assert files.read_output(bad, OutputKind.AUDIT) is None
        assert jobs.get(bad) is None
        assert history.get(bad) is None
        assert history.read_keys(bad) is None
        files.delete_upload(bad)
        jobs.delete(bad)
        history.delete(bad)
    assert outside.exists()
