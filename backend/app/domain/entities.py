from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import datetime

from app.domain.enums import (
    Category,
    EntityType,
    FileFormat,
    JobKind,
    JobStatus,
    ProtectionMethod,
    RiskLevel,
)


# --- Dataset ---
@dataclass(frozen=True, slots=True)
class Dataset:
    columns: tuple[str, ...]
    data: dict[str, list[str]]
    source_format: FileFormat
    sheet: str | None = None
    delimiter: str | None = None

    @property
    def row_count(self) -> int:
        return len(self.data[self.columns[0]]) if self.columns else 0

    def column(self, name: str) -> list[str]:
        return self.data[name]

    def rows(self, start: int = 0, stop: int | None = None) -> list[list[str]]:
        end = self.row_count if stop is None else min(stop, self.row_count)
        return [[self.data[name][index] for name in self.columns] for index in range(start, end)]

    def head(self, count: int) -> "Dataset":
        data = {name: values[:count] for name, values in self.data.items()}
        return Dataset(self.columns, data, self.source_format, self.sheet, self.delimiter)

    def with_columns(self, replacements: Mapping[str, list[str]]) -> "Dataset":
        merged = {**self.data, **replacements}
        return Dataset(self.columns, merged, self.source_format, self.sheet, self.delimiter)


@dataclass(frozen=True, slots=True)
class ColumnProfile:
    name: str
    dtype: str
    missing: int
    unique: int


@dataclass(frozen=True, slots=True)
class SheetInfo:
    name: str
    row_count: int
    column_count: int


@dataclass(frozen=True, slots=True)
class ReadResult:
    dataset: Dataset
    sheets: tuple[SheetInfo, ...]


@dataclass(frozen=True, slots=True)
class WritePlan:
    original: bytes | None = None
    changed: frozenset[str] = frozenset()
    guarded: frozenset[str] = frozenset()
    selected_sheet_only: bool = False


@dataclass(frozen=True, slots=True)
class WrittenDataset:
    data: bytes
    extension: str
    neutralized_cells: int


@dataclass(frozen=True, slots=True)
class UploadedFile:
    file_id: str
    display_name: str
    size_bytes: int
    file_format: FileFormat
    created_at: datetime
    expires_at: datetime
    expired: bool = False


# --- Detection ---
@dataclass(frozen=True, slots=True)
class DetectedEntity:
    column: str
    entity_type: EntityType
    category: Category
    confidence: float
    occurrence_count: int
    masked_sample: str


# --- Risk ---
@dataclass(frozen=True, slots=True)
class ColumnRisk:
    column: str
    entity_type: EntityType
    sensitivity: float
    exposure: float
    confidence: float
    uniqueness: float
    score: float


@dataclass(frozen=True, slots=True)
class RiskDriver:
    column: str
    entity_type: EntityType
    points: int


@dataclass(frozen=True, slots=True)
class RiskAssessment:
    score: int
    level: RiskLevel
    columns: tuple[ColumnRisk, ...]
    drivers: tuple[RiskDriver, ...]


# --- Protection ---
@dataclass(frozen=True, slots=True)
class ColumnPolicy:
    column: str
    method: ProtectionMethod


@dataclass(frozen=True, slots=True)
class ProtectionPolicy:
    columns: tuple[ColumnPolicy, ...]

    def for_column(self, name: str) -> ColumnPolicy | None:
        return next((item for item in self.columns if item.column == name), None)


@dataclass(frozen=True, slots=True)
class AppliedPolicy:
    column: str
    entity_type: EntityType | None
    method: ProtectionMethod


@dataclass(frozen=True, slots=True)
class ProtectionResult:
    dataset: Dataset
    applied: tuple[AppliedPolicy, ...]

    @property
    def encrypted_columns(self) -> tuple[str, ...]:
        return tuple(item.column for item in self.applied if item.method != ProtectionMethod.NONE)


# --- Keys ---
@dataclass(frozen=True, slots=True)
class KeyInfo:
    method: ProtectionMethod
    key_id: str


@dataclass(frozen=True, slots=True)
class CellKey:
    method: ProtectionMethod
    key_id: str
    material: bytes = field(repr=False)

    @property
    def info(self) -> KeyInfo:
        return KeyInfo(self.method, self.key_id)


# --- Jobs ---
@dataclass(frozen=True, slots=True)
class Job:
    job_id: str
    kind: JobKind
    status: JobStatus
    created_at: datetime
    file_expires_at: datetime
    source_name: str
    output_name: str
    file_format: FileFormat
    rows: int
    columns: int
    risk_before: int | None = None
    risk_after: int | None = None
    risk_before_level: RiskLevel | None = None
    risk_after_level: RiskLevel | None = None
    key_ids: tuple[str, ...] = ()
    key_downloaded: bool = False
    decrypted_downloaded: bool = False


# --- Key history ---
@dataclass(frozen=True, slots=True)
class ColumnTreatment:
    column: str
    method: ProtectionMethod


@dataclass(frozen=True, slots=True)
class HistoryEntry:
    entry_id: str
    created_at: datetime
    source_name: str
    output_name: str
    file_format: FileFormat
    rows: int
    columns: int
    keys: tuple[KeyInfo, ...]
    treatments: tuple[ColumnTreatment, ...]
    risk_before: int
    risk_after: int
    risk_before_level: RiskLevel
    risk_after_level: RiskLevel

    @property
    def encrypted_columns(self) -> tuple[str, ...]:
        return tuple(
            item.column for item in self.treatments if item.method != ProtectionMethod.NONE
        )


# --- Device unlock ---
@dataclass(frozen=True, slots=True)
class VerifiedCredential:
    credential_id: bytes
    public_key: bytes
    sign_count: int
    transports: tuple[str, ...]


@dataclass(frozen=True, slots=True)
class Passkey:
    credential_id: bytes
    public_key: bytes
    sign_count: int
    transports: tuple[str, ...]
    label: str
    created_at: datetime
    last_used_at: datetime | None = None
