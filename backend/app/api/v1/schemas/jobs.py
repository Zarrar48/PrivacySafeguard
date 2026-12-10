from datetime import datetime

from pydantic import BaseModel

from app.api.v1.schemas.analysis import AppliedPolicyOut, RiskOut
from app.api.v1.schemas.files import TablePreviewOut
from app.domain.enums import FileFormat, JobKind, JobStatus, ProtectionMethod, RiskLevel


class KeyOut(BaseModel):
    algorithm: ProtectionMethod
    key_id: str


class DownloadOut(BaseModel):
    url: str
    filename: str
    size_bytes: int | None = None


class ProcessDownloadsOut(BaseModel):
    protected: DownloadOut
    key: DownloadOut | None
    audit: DownloadOut


class ProcessEncryptOut(BaseModel):
    job_id: str
    status: JobStatus
    rows_processed: int
    format: FileFormat
    risk_before: RiskOut
    risk_after: RiskOut
    policy_applied: list[AppliedPolicyOut]
    protected_preview: TablePreviewOut
    encrypted_columns: list[str]
    keys: list[KeyOut]
    key_saved: bool
    downloads: ProcessDownloadsOut
    file_expires_at: datetime


class RiskSummaryOut(BaseModel):
    score: int
    level: RiskLevel


class JobOut(BaseModel):
    job_id: str
    kind: JobKind
    status: JobStatus
    source_name: str
    output_name: str
    format: FileFormat
    rows: int
    columns: int
    risk_before: RiskSummaryOut | None
    risk_after: RiskSummaryOut | None
    key_ids: list[str]
    file_expires_at: datetime
    created_at: datetime


class DecryptOut(BaseModel):
    job_id: str
    filename: str
    format: FileFormat
    row_count: int
    columns: list[str]
    decrypted_columns: list[str]
    decrypted_cells: int
    preview: TablePreviewOut
    expires_at: datetime
    download: DownloadOut
