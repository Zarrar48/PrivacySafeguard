import threading
from collections.abc import Mapping

from app.domain.cells import CellSealer, Ciphers
from app.domain.enums import EntityType, ProtectionMethod
from app.domain.policy import suggest_policy
from app.services.results import AnalysisResult, ProtectPreviewResult
from app.services.workflow import ProtectionRequest, ProtectionWorkflow

PREVIEW_PROTECTED_ROWS = 10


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
    def __init__(self, workflow: ProtectionWorkflow, ciphers: Ciphers) -> None:
        self._workflow = workflow
        self._ciphers = ciphers
        self._lock = threading.Lock()
        self._preview_keys: dict[ProtectionMethod, bytes] = {}

    def preview(self, file_id: str, request: ProtectionRequest) -> ProtectPreviewResult:
        analyzed = self._workflow.analyze(file_id, request.sheet, request.overrides)
        sealer = CellSealer(self._ciphers, self._preview_key)
        outcome = self._workflow.protect(
            analyzed, request, sealer.seal_column, rows=PREVIEW_PROTECTED_ROWS
        )
        protected = outcome.result.dataset
        return ProtectPreviewResult(
            columns=protected.columns,
            rows=protected.rows(0, PREVIEW_PROTECTED_ROWS),
            applied=outcome.result.applied,
            risk_before=analyzed.risk_before,
            risk_after=outcome.risk_after,
        )

    # Previews reuse one throwaway key per cipher; RSA keys are slow to make.
    def _preview_key(self, method: ProtectionMethod) -> bytes:
        with self._lock:
            key = self._preview_keys.get(method)
            if key is None:
                key = self._ciphers[method].generate_key()
                self._preview_keys[method] = key
            return key
