from datetime import datetime

from pydantic import BaseModel

from app.api.v1.schemas.analysis import AppliedPolicyOut, RiskOut
from app.api.v1.schemas.files import TablePreviewOut
from app.domain.enums import FileFormat, JobKind, JobStatus, RiskLevel


class DownloadOut(BaseModel):
    url: str
    filename: str
    size_bytes: int | None = None


class ProcessDownloadsOut(BaseModel):
    encrypted: DownloadOut
    key: DownloadOut
    audit: DownloadOut


class ProcessEncryptOut(BaseModel):
    job_id: str
    status: JobStatus
    rows_processed: int
    risk_before: RiskOut
    risk_after: RiskOut
    policy_applied: list[AppliedPolicyOut]
    protected_preview: TablePreviewOut
    downloads: ProcessDownloadsOut
    key_expires_at: datetime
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
    key_expires_at: datetime | None
    file_expires_at: datetime
    created_at: datetime


class DecryptOut(BaseModel):
    job_id: str
    filename: str
    format: FileFormat
    row_count: int
    columns: list[str]
    preview: TablePreviewOut
    expires_at: datetime
    download: DownloadOut
