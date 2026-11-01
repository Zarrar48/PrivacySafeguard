from pydantic import BaseModel, ConfigDict, Field

from app.domain.enums import Category, EntityType, ProtectionMethod, RiskLevel


# --- Requests ---
class RequestModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class OverrideIn(RequestModel):
    column: str
    entity_type: EntityType | None = None


class PolicyItemIn(RequestModel):
    column: str
    method: ProtectionMethod
    params: dict[str, str] = Field(default_factory=dict)


class OptionsIn(RequestModel):
    salted_hash: bool = True
    redaction_text: str = "REDACTED"


class AnalyzeIn(RequestModel):
    sheet: str | None = None
    overrides: list[OverrideIn] = Field(default_factory=list)


class ProtectIn(AnalyzeIn):
    policy: list[PolicyItemIn] | None = None
    options: OptionsIn = Field(default_factory=OptionsIn)


# --- Responses ---
class EntityOut(BaseModel):
    column: str
    entity_type: EntityType
    category: Category
    confidence: float
    occurrence_count: int
    masked_sample: str


class ColumnRiskOut(BaseModel):
    column: str
    entity_type: EntityType
    sensitivity: float
    exposure: float
    confidence: float
    uniqueness: float
    points: int


class DriverOut(BaseModel):
    column: str
    entity_type: EntityType
    points: int


class RiskOut(BaseModel):
    score: int
    level: RiskLevel
    columns: list[ColumnRiskOut]
    drivers: list[DriverOut]


class PolicyItemOut(BaseModel):
    column: str
    method: ProtectionMethod
    params: dict[str, str]


class AppliedPolicyOut(BaseModel):
    column: str
    entity_type: EntityType | None
    requested_method: ProtectionMethod
    applied_method: ProtectionMethod
    params: dict[str, str]
    fallback: bool
    salted: bool | None


class AnalyzeOut(BaseModel):
    entities: list[EntityOut]
    risk_before: RiskOut
    suggested_policy: list[PolicyItemOut]


class ProtectPreviewOut(BaseModel):
    columns: list[str]
    rows: list[list[str]]
    policy_applied: list[AppliedPolicyOut]
    risk_before: RiskOut
    risk_after: RiskOut
