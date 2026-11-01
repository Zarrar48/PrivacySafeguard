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
from app.domain.entities import (
    AppliedPolicy,
    ColumnPolicy,
    DetectedEntity,
    ProtectionOptions,
    RiskAssessment,
)
from app.domain.enums import EntityType
from app.domain.errors import ValidationFailed
from app.services.results import AnalysisResult, PreviewResult, ProtectPreviewResult
from app.services.workflow import ProtectionRequest


# --- Requests ---
def overrides_from(request: AnalyzeIn) -> dict[str, EntityType | None]:
    overrides = {item.column: item.entity_type for item in request.overrides}
    if len(overrides) != len(request.overrides):
        raise ValidationFailed
    return overrides


def policy_from(items: Sequence[PolicyItemIn]) -> tuple[ColumnPolicy, ...]:
    return tuple(ColumnPolicy(item.column, item.method, dict(item.params)) for item in items)


def protection_request_from(body: ProtectIn) -> ProtectionRequest:
    return ProtectionRequest(
        sheet=body.sheet,
        overrides=overrides_from(body),
        policy=None if body.policy is None else policy_from(body.policy),
        options=ProtectionOptions(body.options.salted_hash, body.options.redaction_text),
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
    return AppliedPolicyOut(
        column=item.column,
        entity_type=item.entity_type,
        requested_method=item.requested_method,
        applied_method=item.applied_method,
        params=dict(item.params),
        fallback=item.fallback,
        salted=item.salted,
    )


def analysis_to_out(result: AnalysisResult) -> AnalyzeOut:
    return AnalyzeOut(
        entities=[entity_out(entity) for entity in result.entities],
        risk_before=risk_out(result.risk_before),
        suggested_policy=[
            PolicyItemOut(column=item.column, method=item.method, params=dict(item.params))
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
