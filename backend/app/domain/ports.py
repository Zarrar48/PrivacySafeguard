from collections.abc import Mapping
from datetime import datetime
from typing import Protocol

from app.domain.entities import (
    Dataset,
    DetectedEntity,
    Job,
    ReadResult,
    UploadedFile,
    WrittenDataset,
)
from app.domain.enums import EntityType, FileFormat, OutputKind


# --- Parsing and writing ---
class DatasetReader(Protocol):
    def read(self, data: bytes, file_format: FileFormat, sheet: str | None) -> ReadResult: ...


class DatasetWriter(Protocol):
    def write(self, dataset: Dataset) -> WrittenDataset: ...


# --- Detection ---
class EntityDetector(Protocol):
    def detect(
        self, dataset: Dataset, overrides: Mapping[str, EntityType | None]
    ) -> tuple[DetectedEntity, ...]: ...


# --- Encryption ---
class Cipher(Protocol):
    def generate_key(self) -> bytes: ...

    def encrypt(self, plaintext: bytes, key: bytes) -> bytes: ...

    def decrypt(self, token: bytes, key: bytes) -> bytes: ...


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


class KeyRepository(Protocol):
    def save(self, job_id: str, key: bytes) -> None: ...

    def read(self, job_id: str) -> bytes | None: ...

    def delete(self, job_id: str) -> None: ...


# --- Infrastructure helpers ---
class Clock(Protocol):
    def now(self) -> datetime: ...


class IdGenerator(Protocol):
    def new_id(self) -> str: ...
