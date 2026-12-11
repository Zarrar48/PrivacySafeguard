import json
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from app.domain.entities import AppliedPolicy, DetectedEntity, KeyInfo, RiskAssessment
from app.domain.enums import FileFormat, ProtectionMethod

SCHEMA_VERSION = 3
APP_NAME = "PrivacyGuard"
CIPHER_DESCRIPTIONS: dict[ProtectionMethod, str] = {
    ProtectionMethod.FERNET: "Fernet: AES-128-CBC with HMAC-SHA256, random IV per cell",
    ProtectionMethod.RSA: "RSA-2048 with OAEP and SHA-256, public key encrypts each cell",
    ProtectionMethod.SAES: "Simplified AES: 16-bit block and key, 2 rounds, CBC with random IV",
    ProtectionMethod.VIGENERE: "Vigenere: polyalphabetic shift over A-Z, a-z, 0-9",
    ProtectionMethod.MONOALPHABETIC: "Monoalphabetic substitution over A-Z, a-z, 0-9",
}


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
            "method": item.method.value,
        }
        for item in applied
    ]


@dataclass(frozen=True, slots=True)
class OutputSummary:
    filename: str
    file_format: str
    sha256: str
    keys: tuple[KeyInfo, ...]
    encrypted_columns: tuple[str, ...]
    file_expires_at: datetime
    neutralized_cells: int
    key_saved: bool = True


def _encryption(output: OutputSummary) -> dict[str, Any]:
    return {
        "keys": [
            {
                "algorithm": key.method.value,
                "description": CIPHER_DESCRIPTIONS[key.method],
                "key_id": key.key_id,
            }
            for key in output.keys
        ],
        "encrypted_columns": list(output.encrypted_columns),
        "key_saved_to_history": bool(output.keys) and output.key_saved,
    }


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
    output: OutputSummary,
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
            "encryption": _encryption(output),
            "output": {
                "filename": output.filename,
                "format": output.file_format,
                "sha256": output.sha256,
                "file_expires_at": output.file_expires_at.isoformat(),
            },
            "controls": {"formula_cells_neutralized": output.neutralized_cells},
        }
    )
