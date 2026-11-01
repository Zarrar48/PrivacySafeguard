from dataclasses import dataclass
from datetime import datetime

from app.domain.entities import (
    AppliedPolicy,
    ColumnPolicy,
    ColumnProfile,
    DetectedEntity,
    Job,
    RiskAssessment,
    SheetInfo,
    UploadedFile,
)
from app.domain.enums import FileFormat


@dataclass(frozen=True, slots=True)
class PreviewResult:
    file: UploadedFile
    sheets: tuple[SheetInfo, ...]
    selected_sheet: str | None
    row_count: int
    column_count: int
    columns: tuple[ColumnProfile, ...]
    preview_columns: tuple[str, ...]
    preview_rows: list[list[str]]


@dataclass(frozen=True, slots=True)
class AnalysisResult:
    entities: tuple[DetectedEntity, ...]
    risk_before: RiskAssessment
    suggested_policy: tuple[ColumnPolicy, ...]


@dataclass(frozen=True, slots=True)
class ProtectPreviewResult:
    columns: tuple[str, ...]
    rows: list[list[str]]
    applied: tuple[AppliedPolicy, ...]
    risk_before: RiskAssessment
    risk_after: RiskAssessment


@dataclass(frozen=True, slots=True)
class ProcessResult:
    job: Job
    rows_processed: int
    risk_before: RiskAssessment
    risk_after: RiskAssessment
    applied: tuple[AppliedPolicy, ...]
    protected_columns: tuple[str, ...]
    protected_preview: list[list[str]]
    encrypted_size: int
    key_size: int
    audit_size: int


@dataclass(frozen=True, slots=True)
class DecryptResult:
    job: Job
    file_format: FileFormat
    columns: tuple[str, ...]
    preview_rows: list[list[str]]
    row_count: int


@dataclass(frozen=True, slots=True)
class DownloadPayload:
    data: bytes
    filename: str
    media_type: str


@dataclass(frozen=True, slots=True)
class SweepReport:
    expired_uploads: int
    expired_jobs: int
    expired_keys: int
    swept_at: datetime
