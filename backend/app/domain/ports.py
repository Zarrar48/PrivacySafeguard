from collections.abc import Collection, Mapping, Sequence
from datetime import datetime
from typing import Protocol

from app.domain.entities import (
    CellKey,
    Dataset,
    DetectedEntity,
    HistoryEntry,
    Job,
    Passkey,
    ReadResult,
    UploadedFile,
    VerifiedCredential,
    WritePlan,
    WrittenDataset,
)
from app.domain.enums import EntityType, FileFormat, OutputKind


# --- Parsing and writing ---
class DatasetReader(Protocol):
    def read(self, data: bytes, file_format: FileFormat, sheet: str | None) -> ReadResult: ...


class DatasetWriter(Protocol):
    def write(self, dataset: Dataset, plan: WritePlan) -> WrittenDataset: ...


# --- Detection ---
class EntityDetector(Protocol):
    def detect(
        self, dataset: Dataset, overrides: Mapping[str, EntityType | None]
    ) -> tuple[DetectedEntity, ...]: ...


# --- Encryption ---
class CellCipher(Protocol):
    def generate_key(self) -> bytes: ...

    def normalize_key(self, raw: bytes) -> bytes | None: ...

    def key_id(self, key: bytes) -> str: ...

    def seal(self, value: str, key: bytes) -> str: ...

    def open(self, payload: str, key: bytes) -> str: ...

    def seal_many(self, values: Sequence[str], key: bytes) -> list[str]: ...

    def open_many(self, payloads: Sequence[str], key: bytes) -> list[str]: ...


# --- Storage ---
class FileRepository(Protocol):
    def save_upload(self, meta: UploadedFile, data: bytes) -> None: ...

    def get_upload(self, file_id: str) -> UploadedFile | None: ...

    def read_upload(self, file_id: str) -> bytes | None: ...

    def expire_upload(self, file_id: str) -> None: ...

    def delete_upload(self, file_id: str) -> None: ...

    def list_uploads(self) -> list[UploadedFile]: ...

    def save_output(self, job_id: str, kind: OutputKind, data: bytes) -> None: ...

    def read_output(self, job_id: str, kind: OutputKind) -> bytes | None: ...

    def delete_outputs(self, job_id: str) -> None: ...


class JobRepository(Protocol):
    def save(self, job: Job) -> None: ...

    def get(self, job_id: str) -> Job | None: ...

    def delete(self, job_id: str) -> None: ...

    def list_jobs(self) -> list[Job]: ...


class HistoryRepository(Protocol):
    def add(self, entry: HistoryEntry, keys: Sequence[CellKey]) -> None: ...

    def get(self, entry_id: str) -> HistoryEntry | None: ...

    def list_entries(self) -> list[HistoryEntry]: ...

    def read_keys(self, entry_id: str) -> tuple[CellKey, ...] | None: ...

    def keys_by_id(self, key_ids: Collection[str]) -> dict[str, CellKey]: ...

    def delete(self, entry_id: str) -> None: ...


class CredentialStore(Protocol):
    def user_handle(self) -> bytes: ...

    def list_passkeys(self) -> list[Passkey]: ...

    def add_passkey(self, passkey: Passkey) -> None: ...

    def record_use(self, credential_id: bytes, sign_count: int, used_at: datetime) -> None: ...

    def password_hash(self) -> str | None: ...

    def set_password_hash(self, encoded: str) -> None: ...


# --- Device unlock ---
class PasskeyVerifier(Protocol):
    def registration_options(
        self, user_handle: bytes, exclude: Sequence[bytes], platform_only: bool
    ) -> tuple[dict[str, object], bytes]: ...

    def verify_registration(
        self, credential: Mapping[str, object], challenge: bytes
    ) -> VerifiedCredential: ...

    def authentication_options(
        self, allowed: Sequence[Passkey]
    ) -> tuple[dict[str, object], bytes]: ...

    def verify_authentication(
        self, credential: Mapping[str, object], challenge: bytes, passkey: Passkey
    ) -> int: ...


class PasswordHasher(Protocol):
    def hash(self, password: str) -> str: ...

    def verify(self, password: str, encoded: str) -> bool: ...


# --- Infrastructure helpers ---
class Clock(Protocol):
    def now(self) -> datetime: ...


class IdGenerator(Protocol):
    def new_id(self) -> str: ...
