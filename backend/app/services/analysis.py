import secrets
from collections.abc import Mapping

from app.domain.enums import EntityType
from app.domain.policy import suggest_policy
from app.services.results import AnalysisResult, ProtectPreviewResult
from app.services.workflow import ProtectionRequest, ProtectionWorkflow

PREVIEW_PROTECTED_ROWS = 10
SALT_BYTES = 32


class AnalyzeService:
    def __init__(self, workflow: ProtectionWorkflow) -> None:
        self._workflow = workflow

    def analyze(
        self, file_id: str, sheet: str | None, overrides: Mapping[str, EntityType | None]
    ) -> AnalysisResult:
        analyzed = self._workflow.analyze(file_id, sheet, overrides)
        return AnalysisResult(
            entities=analyzed.entities,
            risk_before=analyzed.risk_before,
            suggested_policy=suggest_policy(analyzed.entities),
        )


class ProtectPreviewService:
    def __init__(self, workflow: ProtectionWorkflow) -> None:
        self._workflow = workflow

    def preview(self, file_id: str, request: ProtectionRequest) -> ProtectPreviewResult:
        analyzed = self._workflow.analyze(file_id, request.sheet, request.overrides)
        outcome = self._workflow.protect(analyzed, request, secrets.token_bytes(SALT_BYTES))
        protected = outcome.result.dataset
        return ProtectPreviewResult(
            columns=protected.columns,
            rows=protected.rows(0, PREVIEW_PROTECTED_ROWS),
            applied=outcome.result.applied,
            risk_before=analyzed.risk_before,
            risk_after=outcome.risk_after,
        )
