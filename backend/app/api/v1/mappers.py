from collections.abc import Sequence

from app.api.v1.schemas.analysis import (
    AnalyzeIn,
    AnalyzeOut,
    AppliedPolicyOut,
    ColumnRiskOut,
    DriverOut,
    EntityOut,
    PolicyItemIn,
    PolicyItemOut,
    ProtectIn,
    ProtectPreviewOut,
    RiskOut,
)
from app.api.v1.schemas.files import (
    ColumnProfileOut,
    FileSummaryOut,
    SheetOut,
    TablePreviewOut,
)
from app.api.v1.schemas.jobs import (
    DecryptOut,
    DownloadOut,
    JobOut,
    KeyOut,
    ProcessDownloadsOut,
    ProcessEncryptOut,
    RiskSummaryOut,
)
from app.api.v1.schemas.vault import (
    CeremonyOut,
    HistoryEntryOut,
    HistoryOut,
    TreatmentOut,
    UnlockOut,
    VaultStatusOut,
)
from app.domain.entities import (
    AppliedPolicy,
    ColumnPolicy,
    DetectedEntity,
    HistoryEntry,
    Job,
    KeyInfo,
    RiskAssessment,
)
from app.domain.enums import EntityType, FileFormat, RiskLevel
from app.domain.errors import ValidationFailed
from app.services.results import (
    AnalysisResult,
    DecryptResult,
    PreviewResult,
    ProcessResult,
    ProtectPreviewResult,
)
from app.services.vault import CeremonyOptions, UnlockGrant, VaultStatus
from app.services.workflow import ProtectionRequest

API_PREFIX = "/api/v1"


# --- Requests ---
def overrides_from(request: AnalyzeIn) -> dict[str, EntityType | None]:
    overrides = {item.column: item.entity_type for item in request.overrides}
    if len(overrides) != len(request.overrides):
        raise ValidationFailed
    return overrides


def policy_from(items: Sequence[PolicyItemIn]) -> tuple[ColumnPolicy, ...]:
    return tuple(ColumnPolicy(item.column, item.method) for item in items)


def protection_request_from(body: ProtectIn) -> ProtectionRequest:
    return ProtectionRequest(
        sheet=body.sheet,
        overrides=overrides_from(body),
        policy=None if body.policy is None else policy_from(body.policy),
    )


# --- Analysis ---
def entity_out(entity: DetectedEntity) -> EntityOut:
    return EntityOut(
        column=entity.column,
        entity_type=entity.entity_type,
        category=entity.category,
        confidence=entity.confidence,
        occurrence_count=entity.occurrence_count,
        masked_sample=entity.masked_sample,
    )


def risk_out(risk: RiskAssessment) -> RiskOut:
    return RiskOut(
        score=risk.score,
        level=risk.level,
        columns=[
            ColumnRiskOut(
                column=item.column,
                entity_type=item.entity_type,
                sensitivity=item.sensitivity,
                exposure=round(item.exposure, 4),
                confidence=item.confidence,
                uniqueness=round(item.uniqueness, 4),
                points=round(100 * item.score),
            )
            for item in risk.columns
        ],
        drivers=[
            DriverOut(column=item.column, entity_type=item.entity_type, points=item.points)
            for item in risk.drivers
        ],
    )


def applied_out(item: AppliedPolicy) -> AppliedPolicyOut:
    return AppliedPolicyOut(column=item.column, entity_type=item.entity_type, method=item.method)


def keys_out(keys: Sequence[KeyInfo]) -> list[KeyOut]:
    return [KeyOut(algorithm=key.method, key_id=key.key_id) for key in keys]


def analysis_to_out(result: AnalysisResult) -> AnalyzeOut:
    return AnalyzeOut(
        entities=[entity_out(entity) for entity in result.entities],
        risk_before=risk_out(result.risk_before),
        suggested_policy=[
            PolicyItemOut(column=item.column, method=item.method)
            for item in result.suggested_policy
        ],
    )


def protect_preview_to_out(result: ProtectPreviewResult) -> ProtectPreviewOut:
    return ProtectPreviewOut(
        columns=list(result.columns),
        rows=result.rows,
        policy_applied=[applied_out(item) for item in result.applied],
        risk_before=risk_out(result.risk_before),
        risk_after=risk_out(result.risk_after),
    )


# --- Jobs ---
def _risk_summary(score: int | None, level: RiskLevel | None) -> RiskSummaryOut | None:
    if score is None or level is None:
        return None
    return RiskSummaryOut(score=score, level=level)


def job_to_out(job: Job) -> JobOut:
    return JobOut(
        job_id=job.job_id,
        kind=job.kind,
        status=job.status,
        source_name=job.source_name,
        output_name=job.output_name,
        format=job.file_format,
        rows=job.rows,
        columns=job.columns,
        risk_before=_risk_summary(job.risk_before, job.risk_before_level),
        risk_after=_risk_summary(job.risk_after, job.risk_after_level),
        key_ids=list(job.key_ids),
        file_expires_at=job.file_expires_at,
        created_at=job.created_at,
    )


def process_to_out(result: ProcessResult) -> ProcessEncryptOut:
    job = result.job
    base = f"{API_PREFIX}/jobs/{job.job_id}"
    key = (
        None
        if result.key_size is None
        else DownloadOut(url=f"{base}/key", filename=result.key_name, size_bytes=result.key_size)
    )
    return ProcessEncryptOut(
        job_id=job.job_id,
        status=job.status,
        rows_processed=result.rows_processed,
        format=FileFormat(job.output_name.rsplit(".", 1)[-1]),
        risk_before=risk_out(result.risk_before),
        risk_after=risk_out(result.risk_after),
        policy_applied=[applied_out(item) for item in result.applied],
        protected_preview=TablePreviewOut(
            columns=list(result.protected_columns), rows=result.protected_preview
        ),
        encrypted_columns=list(result.encrypted_columns),
        keys=keys_out(result.keys),
        key_saved=result.key_saved,
        downloads=ProcessDownloadsOut(
            protected=DownloadOut(
                url=f"{base}/protected",
                filename=result.output_name,
                size_bytes=result.protected_size,
            ),
            key=key,
            audit=DownloadOut(
                url=f"{base}/audit", filename=result.audit_name, size_bytes=result.audit_size
            ),
        ),
        file_expires_at=job.file_expires_at,
    )


def decrypt_to_out(result: DecryptResult) -> DecryptOut:
    job = result.job
    return DecryptOut(
        job_id=job.job_id,
        filename=job.output_name,
        format=result.file_format,
        row_count=result.row_count,
        columns=list(result.columns),
        decrypted_columns=list(result.decrypted_columns),
        decrypted_cells=result.decrypted_cells,
        preview=TablePreviewOut(columns=list(result.columns), rows=result.preview_rows),
        expires_at=job.file_expires_at,
        download=DownloadOut(
            url=f"{API_PREFIX}/jobs/{job.job_id}/decrypted", filename=job.output_name
        ),
    )


# --- Unlock and history ---
def vault_status_out(status: VaultStatus) -> VaultStatusOut:
    return VaultStatusOut(
        configured=status.configured,
        passkeys=status.passkeys,
        password=status.password,
        unlocked=status.unlocked,
        expires_at=status.expires_at,
    )


def ceremony_out(ceremony: CeremonyOptions) -> CeremonyOut:
    return CeremonyOut(challenge_id=ceremony.challenge_id, options=dict(ceremony.options))


def unlock_out(grant: UnlockGrant) -> UnlockOut:
    return UnlockOut(token=grant.token, expires_at=grant.expires_at)


def history_entry_out(entry: HistoryEntry) -> HistoryEntryOut:
    return HistoryEntryOut(
        entry_id=entry.entry_id,
        created_at=entry.created_at,
        source_name=entry.source_name,
        output_name=entry.output_name,
        format=entry.file_format,
        rows=entry.rows,
        columns=entry.columns,
        keys=keys_out(entry.keys),
        encrypted_columns=list(entry.encrypted_columns),
        treatments=[
            TreatmentOut(column=item.column, method=item.method) for item in entry.treatments
        ],
        risk_before=RiskSummaryOut(score=entry.risk_before, level=entry.risk_before_level),
        risk_after=RiskSummaryOut(score=entry.risk_after, level=entry.risk_after_level),
        key_url=f"{API_PREFIX}/history/{entry.entry_id}/key",
    )


def history_out(entries: Sequence[HistoryEntry]) -> HistoryOut:
    return HistoryOut(entries=[history_entry_out(entry) for entry in entries])


# --- Files ---


def preview_to_summary(result: PreviewResult) -> FileSummaryOut:
    return FileSummaryOut(
        file_id=result.file.file_id,
        filename=result.file.display_name,
        size_bytes=result.file.size_bytes,
        format=result.file.file_format,
        sheets=[
            SheetOut(name=sheet.name, row_count=sheet.row_count, column_count=sheet.column_count)
            for sheet in result.sheets
        ],
        selected_sheet=result.selected_sheet,
        row_count=result.row_count,
        column_count=result.column_count,
        columns=[
            ColumnProfileOut(
                name=profile.name,
                dtype=profile.dtype,
                missing=profile.missing,
                unique=profile.unique,
            )
            for profile in result.columns
        ],
        preview=TablePreviewOut(columns=list(result.preview_columns), rows=result.preview_rows),
        expires_at=result.file.expires_at,
    )
