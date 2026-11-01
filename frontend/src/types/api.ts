export type EntityType =
  | 'PERSON'
  | 'EMAIL_ADDRESS'
  | 'PHONE_NUMBER'
  | 'PK_PHONE'
  | 'PK_CNIC'
  | 'LOCATION'
  | 'DATE_TIME'
  | 'AGE'
  | 'CITY'
  | 'DEPARTMENT'
  | 'GENDER'
  | 'DATE_OF_BIRTH'
  | 'SALARY'
  | 'SENSITIVE_ATTRIBUTE';

export type Category =
  'critical_identifier' | 'direct_identifier' | 'quasi_identifier' | 'sensitive_attribute';

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type ProtectionMethod = 'none' | 'mask' | 'redact' | 'pseudonymize' | 'hash' | 'generalize';
export type FileFormat = 'csv' | 'xlsx' | 'xls';
export type JobKind = 'encrypt' | 'decrypt';
export type JobStatus = 'completed' | 'expired';

export interface ColumnProfile {
  name: string;
  dtype: string;
  missing: number;
  unique: number;
}

export interface SheetInfo {
  name: string;
  row_count: number;
  column_count: number;
}

export interface TablePreview {
  columns: string[];
  rows: string[][];
}

export interface FileSummary {
  file_id: string;
  filename: string;
  size_bytes: number;
  format: FileFormat;
  sheets: SheetInfo[];
  selected_sheet: string | null;
  row_count: number;
  column_count: number;
  columns: ColumnProfile[];
  preview: TablePreview;
  expires_at: string;
}

export interface DetectedEntity {
  column: string;
  entity_type: EntityType;
  category: Category;
  confidence: number;
  occurrence_count: number;
  masked_sample: string;
}

export interface ColumnRisk {
  column: string;
  entity_type: EntityType;
  sensitivity: number;
  exposure: number;
  confidence: number;
  uniqueness: number;
  points: number;
}

export interface RiskDriver {
  column: string;
  entity_type: EntityType;
  points: number;
}

export interface Risk {
  score: number;
  level: RiskLevel;
  columns: ColumnRisk[];
  drivers: RiskDriver[];
}

export interface PolicyItem {
  column: string;
  method: ProtectionMethod;
  params: Record<string, string>;
}

export interface AppliedPolicy {
  column: string;
  entity_type: EntityType | null;
  requested_method: ProtectionMethod;
  applied_method: ProtectionMethod;
  params: Record<string, string>;
  fallback: boolean;
  salted: boolean | null;
}

export interface Override {
  column: string;
  entity_type: EntityType | null;
}

export interface AnalyzeResponse {
  entities: DetectedEntity[];
  risk_before: Risk;
  suggested_policy: PolicyItem[];
}

export interface ProtectPreviewResponse {
  columns: string[];
  rows: string[][];
  policy_applied: AppliedPolicy[];
  risk_before: Risk;
  risk_after: Risk;
}

export interface ProtectRequest {
  sheet?: string | null;
  overrides: Override[];
  policy: PolicyItem[];
  options: { salted_hash: boolean; redaction_text: string };
}

export interface DownloadLink {
  url: string;
  filename: string;
  size_bytes: number | null;
}

export interface ProcessEncryptResponse {
  job_id: string;
  status: JobStatus;
  rows_processed: number;
  risk_before: Risk;
  risk_after: Risk;
  policy_applied: AppliedPolicy[];
  protected_preview: TablePreview;
  downloads: { encrypted: DownloadLink; key: DownloadLink; audit: DownloadLink };
  key_expires_at: string;
  file_expires_at: string;
}

export interface DecryptResponse {
  job_id: string;
  filename: string;
  format: FileFormat;
  row_count: number;
  columns: string[];
  preview: TablePreview;
  expires_at: string;
  download: DownloadLink;
}

export interface HealthResponse {
  status: string;
  version: string;
}

export interface AuditReportData {
  schema_version: number;
  job_id: string;
  created_at: string;
  app: { name: string; version: string };
  source: {
    filename: string;
    format: FileFormat;
    sheet: string | null;
    rows: number;
    columns: number;
  };
  detection: {
    column: string;
    entity_type: EntityType;
    category: Category;
    confidence: number;
    occurrences: number;
    masked_sample: string;
  }[];
  risk: {
    before: { score: number; level: RiskLevel };
    after: { score: number; level: RiskLevel };
  };
  policy: {
    column: string;
    entity_type: EntityType | null;
    method: ProtectionMethod;
    requested_method: ProtectionMethod;
    fell_back_to_redact: boolean;
    params: Record<string, string>;
    salted: boolean | null;
  }[];
  encryption: {
    algorithm: string;
    compression: string;
    payload_sha256: string;
    key_expires_at: string;
    file_expires_at: string;
  };
  controls: { formula_cells_neutralized: number };
}
