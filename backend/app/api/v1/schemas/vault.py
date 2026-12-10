from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.api.v1.schemas.jobs import KeyOut, RiskSummaryOut
from app.domain.enums import FileFormat, ProtectionMethod

MAX_CHALLENGE_ID = 64
MAX_LABEL = 60
MAX_PASSWORD = 128


class RequestModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


# --- Unlock ---
class VaultStatusOut(BaseModel):
    configured: bool
    passkeys: int
    password: bool
    unlocked: bool
    expires_at: datetime | None


class PasskeyOptionsIn(RequestModel):
    platform_only: bool = True


class CeremonyOut(BaseModel):
    challenge_id: str
    options: dict[str, Any]


class PasskeyIn(RequestModel):
    challenge_id: str = Field(min_length=1, max_length=MAX_CHALLENGE_ID)
    credential: dict[str, Any]
    label: str | None = Field(default=None, max_length=MAX_LABEL)


class UnlockIn(RequestModel):
    challenge_id: str = Field(min_length=1, max_length=MAX_CHALLENGE_ID)
    credential: dict[str, Any]


class PasswordIn(RequestModel):
    password: str = Field(min_length=1, max_length=MAX_PASSWORD)


class UnlockOut(BaseModel):
    token: str
    expires_at: datetime


# --- History ---
class TreatmentOut(BaseModel):
    column: str
    method: ProtectionMethod


class HistoryEntryOut(BaseModel):
    entry_id: str
    created_at: datetime
    source_name: str
    output_name: str
    format: FileFormat
    rows: int
    columns: int
    keys: list[KeyOut]
    encrypted_columns: list[str]
    treatments: list[TreatmentOut]
    risk_before: RiskSummaryOut
    risk_after: RiskSummaryOut
    key_url: str


class HistoryOut(BaseModel):
    entries: list[HistoryEntryOut]
