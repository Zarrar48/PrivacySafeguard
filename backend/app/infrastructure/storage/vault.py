import contextlib
import json
import os
import secrets
import sqlite3
import threading
from collections.abc import Collection, Iterator, Sequence
from datetime import datetime
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

from app.domain.entities import CellKey, ColumnTreatment, HistoryEntry, KeyInfo, Passkey
from app.domain.enums import LEGACY_METHODS, FileFormat, ProtectionMethod, RiskLevel
from app.infrastructure.storage.layout import is_valid_id, read_if_exists, write_atomic

DATABASE_NAME = "vault.sqlite3"
MASTER_KEY_NAME = "master.key"
USER_HANDLE_BYTES = 32
SCHEMA = """
CREATE TABLE IF NOT EXISTS history (
    entry_id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    source_name TEXT NOT NULL,
    output_name TEXT NOT NULL,
    file_format TEXT NOT NULL,
    row_count INTEGER NOT NULL,
    column_count INTEGER NOT NULL,
    key_id TEXT NOT NULL,
    treatments TEXT NOT NULL,
    risk_before INTEGER NOT NULL,
    risk_after INTEGER NOT NULL,
    risk_before_level TEXT NOT NULL,
    risk_after_level TEXT NOT NULL,
    wrapped_key BLOB NOT NULL
);
CREATE INDEX IF NOT EXISTS history_by_key ON history (key_id);
CREATE TABLE IF NOT EXISTS history_keys (
    entry_id TEXT NOT NULL,
    key_id TEXT NOT NULL,
    algorithm TEXT NOT NULL,
    wrapped_key BLOB NOT NULL,
    PRIMARY KEY (entry_id, key_id)
);
CREATE INDEX IF NOT EXISTS history_keys_by_key ON history_keys (key_id);
INSERT OR IGNORE INTO history_keys (entry_id, key_id, algorithm, wrapped_key)
    SELECT entry_id, key_id, 'fernet', wrapped_key FROM history
    WHERE key_id != '' AND length(wrapped_key) > 0;
CREATE TABLE IF NOT EXISTS passkeys (
    credential_id BLOB PRIMARY KEY,
    public_key BLOB NOT NULL,
    sign_count INTEGER NOT NULL,
    transports TEXT NOT NULL,
    label TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_used_at TEXT
);
CREATE TABLE IF NOT EXISTS settings (
    name TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""
INSERT_HISTORY = (
    "INSERT INTO history (entry_id, created_at, source_name, output_name, file_format, "
    "row_count, column_count, key_id, treatments, risk_before, risk_after, risk_before_level, "
    "risk_after_level, wrapped_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
)
SELECT_HISTORY = (
    "SELECT entry_id, created_at, source_name, output_name, file_format, row_count, "
    "column_count, key_id, treatments, risk_before, risk_after, risk_before_level, "
    "risk_after_level FROM history"
)
SELECT_PASSKEYS = (
    "SELECT credential_id, public_key, sign_count, transports, label, created_at, last_used_at "
    "FROM passkeys ORDER BY created_at"
)


# --- Database ---
class VaultDatabase:
    def __init__(self, directory: Path) -> None:
        self._directory = directory
        self._path = directory / DATABASE_NAME
        self._lock = threading.Lock()
        self._wrapper: Fernet | None = None

    def ensure(self) -> None:
        self._directory.mkdir(parents=True, exist_ok=True)
        with self.connect() as connection:
            connection.executescript(SCHEMA)
        with contextlib.suppress(OSError):
            os.chmod(self._path, 0o600)

    @contextlib.contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        connection = sqlite3.connect(self._path, timeout=10)
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    # --- Key wrapping ---
    def wrapper(self) -> Fernet:
        with self._lock:
            if self._wrapper is None:
                self._wrapper = Fernet(self._master_key())
            return self._wrapper

    def _master_key(self) -> bytes:
        path = self._directory / MASTER_KEY_NAME
        existing = read_if_exists(path)
        if existing is not None:
            return existing.strip()
        key = Fernet.generate_key()
        write_atomic(path, key)
        return key


# --- Mapping ---
def _blob(value: object) -> bytes:
    if isinstance(value, bytes):
        return value
    raise TypeError


def _int(value: object) -> int:
    if isinstance(value, int):
        return value
    raise TypeError


def _treatments_json(entry: HistoryEntry) -> str:
    return json.dumps(
        [{"column": item.column, "method": item.method.value} for item in entry.treatments]
    )


# Older entries may name methods that no longer exist; those are skipped.
def _method(name: str) -> ProtectionMethod | None:
    if name in LEGACY_METHODS:
        return LEGACY_METHODS[name]
    try:
        return ProtectionMethod(name)
    except ValueError:
        return None


def _treatments(raw: str) -> tuple[ColumnTreatment, ...]:
    found: list[ColumnTreatment] = []
    for item in json.loads(raw):
        method = _method(str(item["method"]))
        if method is not None and method != ProtectionMethod.NONE:
            found.append(ColumnTreatment(str(item["column"]), method))
    return tuple(found)


def _entry(row: tuple[object, ...], keys: tuple[KeyInfo, ...]) -> HistoryEntry:
    return HistoryEntry(
        entry_id=str(row[0]),
        created_at=datetime.fromisoformat(str(row[1])),
        source_name=str(row[2]),
        output_name=str(row[3]),
        file_format=FileFormat(str(row[4])),
        rows=_int(row[5]),
        columns=_int(row[6]),
        keys=keys,
        treatments=_treatments(str(row[8])),
        risk_before=_int(row[9]),
        risk_after=_int(row[10]),
        risk_before_level=RiskLevel(str(row[11])),
        risk_after_level=RiskLevel(str(row[12])),
    )


def _passkey(row: tuple[object, ...]) -> Passkey:
    last_used = row[6]
    return Passkey(
        credential_id=_blob(row[0]),
        public_key=_blob(row[1]),
        sign_count=_int(row[2]),
        transports=tuple(str(item) for item in json.loads(str(row[3]))),
        label=str(row[4]),
        created_at=datetime.fromisoformat(str(row[5])),
        last_used_at=None if last_used is None else datetime.fromisoformat(str(last_used)),
    )


# --- History ---
class SqliteHistoryRepository:
    def __init__(self, database: VaultDatabase) -> None:
        self._db = database

    def add(self, entry: HistoryEntry, keys: Sequence[CellKey]) -> None:
        wrapper = self._db.wrapper()
        with self._db.connect() as connection:
            connection.execute(
                INSERT_HISTORY,
                (
                    entry.entry_id,
                    entry.created_at.isoformat(),
                    entry.source_name,
                    entry.output_name,
                    entry.file_format.value,
                    entry.rows,
                    entry.columns,
                    "",
                    _treatments_json(entry),
                    entry.risk_before,
                    entry.risk_after,
                    entry.risk_before_level.value,
                    entry.risk_after_level.value,
                    b"",
                ),
            )
            connection.executemany(
                "INSERT INTO history_keys (entry_id, key_id, algorithm, wrapped_key) "
                "VALUES (?, ?, ?, ?)",
                [
                    (entry.entry_id, key.key_id, key.method.value, wrapper.encrypt(key.material))
                    for key in keys
                ],
            )

    def get(self, entry_id: str) -> HistoryEntry | None:
        if not is_valid_id(entry_id):
            return None
        with self._db.connect() as connection:
            row = connection.execute(SELECT_HISTORY + " WHERE entry_id = ?", (entry_id,)).fetchone()
            infos = self._infos(connection, entry_id)
        return None if row is None else _entry(tuple(row), infos.get(entry_id, ()))

    def list_entries(self) -> list[HistoryEntry]:
        with self._db.connect() as connection:
            rows = connection.execute(
                SELECT_HISTORY + " ORDER BY created_at DESC, entry_id DESC"
            ).fetchall()
            infos = self._infos(connection, None)
        return [_entry(tuple(row), infos.get(str(row[0]), ())) for row in rows]

    def read_keys(self, entry_id: str) -> tuple[CellKey, ...] | None:
        if not is_valid_id(entry_id):
            return None
        with self._db.connect() as connection:
            rows = connection.execute(
                "SELECT algorithm, key_id, wrapped_key FROM history_keys WHERE entry_id = ? "
                "ORDER BY rowid",
                (entry_id,),
            ).fetchall()
        keys = [self._key(tuple(row)) for row in rows]
        if not keys or any(key is None for key in keys):
            return None
        return tuple(key for key in keys if key is not None)

    def keys_by_id(self, key_ids: Collection[str]) -> dict[str, CellKey]:
        found: dict[str, CellKey] = {}
        with self._db.connect() as connection:
            for key_id in sorted(set(key_ids)):
                row = connection.execute(
                    "SELECT algorithm, key_id, wrapped_key FROM history_keys WHERE key_id = ? "
                    "LIMIT 1",
                    (key_id,),
                ).fetchone()
                key = None if row is None else self._key(tuple(row))
                if key is not None:
                    found[key_id] = key
        return found

    def delete(self, entry_id: str) -> None:
        if not is_valid_id(entry_id):
            return
        with self._db.connect() as connection:
            connection.execute("DELETE FROM history_keys WHERE entry_id = ?", (entry_id,))
            connection.execute("DELETE FROM history WHERE entry_id = ?", (entry_id,))

    @staticmethod
    def _infos(
        connection: sqlite3.Connection, entry_id: str | None
    ) -> dict[str, tuple[KeyInfo, ...]]:
        query = "SELECT entry_id, algorithm, key_id FROM history_keys"
        rows = (
            connection.execute(query + " ORDER BY rowid").fetchall()
            if entry_id is None
            else connection.execute(
                query + " WHERE entry_id = ? ORDER BY rowid", (entry_id,)
            ).fetchall()
        )
        grouped: dict[str, list[KeyInfo]] = {}
        for owner, algorithm, key_id in rows:
            method = _method(str(algorithm))
            if method is not None:
                grouped.setdefault(str(owner), []).append(KeyInfo(method, str(key_id)))
        return {owner: tuple(items) for owner, items in grouped.items()}

    def _key(self, row: tuple[object, ...]) -> CellKey | None:
        method = _method(str(row[0]))
        try:
            material = self._db.wrapper().decrypt(_blob(row[2]))
        except InvalidToken:
            return None
        return None if method is None else CellKey(method, str(row[1]), material)


# --- Unlock credentials ---
class SqliteCredentialStore:
    def __init__(self, database: VaultDatabase) -> None:
        self._db = database

    def user_handle(self) -> bytes:
        with self._db.connect() as connection:
            row = connection.execute(
                "SELECT value FROM settings WHERE name = 'user_handle'"
            ).fetchone()
            if row is not None:
                return bytes.fromhex(str(row[0]))
            handle = secrets.token_bytes(USER_HANDLE_BYTES)
            connection.execute(
                "INSERT INTO settings (name, value) VALUES ('user_handle', ?)", (handle.hex(),)
            )
            return handle

    def list_passkeys(self) -> list[Passkey]:
        with self._db.connect() as connection:
            rows = connection.execute(SELECT_PASSKEYS).fetchall()
        return [_passkey(tuple(row)) for row in rows]

    def add_passkey(self, passkey: Passkey) -> None:
        with self._db.connect() as connection:
            connection.execute(
                "INSERT INTO passkeys (credential_id, public_key, sign_count, transports, label, "
                "created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    passkey.credential_id,
                    passkey.public_key,
                    passkey.sign_count,
                    json.dumps(list(passkey.transports)),
                    passkey.label,
                    passkey.created_at.isoformat(),
                    None,
                ),
            )

    def record_use(self, credential_id: bytes, sign_count: int, used_at: datetime) -> None:
        with self._db.connect() as connection:
            connection.execute(
                "UPDATE passkeys SET sign_count = ?, last_used_at = ? WHERE credential_id = ?",
                (sign_count, used_at.isoformat(), credential_id),
            )

    def password_hash(self) -> str | None:
        with self._db.connect() as connection:
            row = connection.execute(
                "SELECT value FROM settings WHERE name = 'password_hash'"
            ).fetchone()
        return None if row is None else str(row[0])

    def set_password_hash(self, encoded: str) -> None:
        with self._db.connect() as connection:
            connection.execute(
                "INSERT INTO settings (name, value) VALUES ('password_hash', ?) "
                "ON CONFLICT(name) DO UPDATE SET value = excluded.value",
                (encoded,),
            )
