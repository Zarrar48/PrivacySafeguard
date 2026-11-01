import json
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from app.domain.entities import AppliedPolicy, DetectedEntity, RiskAssessment
from app.domain.enums import FileFormat

SCHEMA_VERSION = 1
APP_NAME = "PrivacyGuard"
CIPHER_DESCRIPTION = "Fernet (AES-128-CBC + HMAC-SHA256)"
COMPRESSION_DESCRIPTION = "zlib"


@dataclass(frozen=True, slots=True)
class AuditReport:
    payload: dict[str, Any]

    def to_json(self) -> bytes:
        return json.dumps(self.payload, indent=2, ensure_ascii=True).encode("utf-8") + b"\n"


# --- Sections ---
def _risk(assessment: RiskAssessment) -> dict[str, Any]:
    return {
        "score": assessment.score,
        "level": assessment.level.value,
        "top_drivers": [
            {"column": item.column, "entity_type": item.entity_type.value, "points": item.points}
            for item in assessment.drivers
        ],
    }


def _detection(entities: Sequence[DetectedEntity]) -> list[dict[str, Any]]:
    return [
        {
            "column": item.column,
            "entity_type": item.entity_type.value,
            "category": item.category.value,
            "confidence": item.confidence,
            "occurrences": item.occurrence_count,
            "masked_sample": item.masked_sample,
        }
        for item in entities
    ]


def _policy(applied: Sequence[AppliedPolicy]) -> list[dict[str, Any]]:
    return [
        {
            "column": item.column,
            "entity_type": None if item.entity_type is None else item.entity_type.value,
            "method": item.applied_method.value,
            "requested_method": item.requested_method.value,
            "fell_back_to_redact": item.fallback,
            "params": dict(item.params),
            "salted": item.salted,
        }
        for item in applied
    ]


def build_audit(
    *,
    job_id: str,
    created_at: datetime,
    app_version: str,
    source_name: str,
    source_format: FileFormat,
    sheet: str | None,
    rows: int,
    columns: int,
    entities: Sequence[DetectedEntity],
    risk_before: RiskAssessment,
    risk_after: RiskAssessment,
    applied: Sequence[AppliedPolicy],
    payload_sha256: str,
    key_expires_at: datetime,
    file_expires_at: datetime,
    neutralized_cells: int,
) -> AuditReport:
    return AuditReport(
        {
            "schema_version": SCHEMA_VERSION,
            "job_id": job_id,
            "created_at": created_at.isoformat(),
            "app": {"name": APP_NAME, "version": app_version},
            "source": {
                "filename": source_name,
                "format": source_format.value,
                "sheet": sheet,
                "rows": rows,
                "columns": columns,
            },
            "detection": _detection(entities),
            "risk": {"before": _risk(risk_before), "after": _risk(risk_after)},
            "policy": _policy(applied),
            "encryption": {
                "algorithm": CIPHER_DESCRIPTION,
                "compression": COMPRESSION_DESCRIPTION,
                "payload_sha256": payload_sha256,
                "key_expires_at": key_expires_at.isoformat(),
                "file_expires_at": file_expires_at.isoformat(),
            },
            "controls": {"formula_cells_neutralized": neutralized_cells},
        }
    )
