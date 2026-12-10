import type {
  AnalyzeResponse,
  AppliedPolicy,
  DetectedEntity,
  FileSummary,
  HistoryEntry,
  ProcessEncryptResponse,
  Risk,
  VaultStatus,
} from '@/types/api';

export function makeRisk(score: number, level: Risk['level'], driver = 'cnic'): Risk {
  return {
    score,
    level,
    columns: [
      {
        column: driver,
        entity_type: 'PK_CNIC',
        sensitivity: 1,
        exposure: 1,
        confidence: 0.99,
        uniqueness: 1,
        points: score,
      },
    ],
    drivers: [{ column: driver, entity_type: 'PK_CNIC', points: score }],
  };
}

export function makeEntity(overrides: Partial<DetectedEntity> = {}): DetectedEntity {
  return {
    column: 'cnic',
    entity_type: 'PK_CNIC',
    category: 'critical_identifier',
    confidence: 0.99,
    occurrence_count: 3,
    masked_sample: '3****-*******-*',
    ...overrides,
  };
}

export function makeFile(overrides: Partial<FileSummary> = {}): FileSummary {
  return {
    file_id: 'a'.repeat(32),
    filename: 'sample.csv',
    size_bytes: 288,
    format: 'csv',
    sheets: [],
    selected_sheet: null,
    row_count: 3,
    column_count: 3,
    columns: [
      { name: 'name', dtype: 'text', missing: 0, unique: 3 },
      { name: 'cnic', dtype: 'text', missing: 0, unique: 3 },
      { name: 'age', dtype: 'integer', missing: 0, unique: 3 },
    ],
    preview: {
      columns: ['name', 'cnic', 'age'],
      rows: [
        ['Ahmad Ibrahim', '35202-1234567-1', '21'],
        ['Ali Khan', '35201-7654321-2', '24'],
        ['Sara Ahmed', '35203-1122334-3', '22'],
      ],
    },
    expires_at: '2026-11-01T11:00:00+00:00',
    ...overrides,
  };
}

export function makeAnalysis(overrides: Partial<AnalyzeResponse> = {}): AnalyzeResponse {
  return {
    entities: [
      makeEntity({
        column: 'name',
        entity_type: 'PERSON',
        category: 'direct_identifier',
        masked_sample: 'A**** *******',
      }),
      makeEntity(),
      makeEntity({
        column: 'age',
        entity_type: 'AGE',
        category: 'quasi_identifier',
        masked_sample: '2*',
      }),
    ],
    risk_before: makeRisk(95, 'critical'),
    suggested_policy: [
      { column: 'name', method: 'fernet' },
      { column: 'cnic', method: 'fernet' },
      { column: 'age', method: 'fernet' },
    ],
    ...overrides,
  };
}

export function makeApplied(overrides: Partial<AppliedPolicy> = {}): AppliedPolicy {
  return {
    column: 'cnic',
    entity_type: 'PK_CNIC',
    method: 'fernet',
    ...overrides,
  };
}

export function makeResult(
  overrides: Partial<ProcessEncryptResponse> = {},
): ProcessEncryptResponse {
  return {
    job_id: 'b'.repeat(32),
    status: 'completed',
    rows_processed: 3,
    format: 'csv',
    risk_before: makeRisk(95, 'critical'),
    risk_after: makeRisk(15, 'low'),
    policy_applied: [makeApplied()],
    protected_preview: { columns: ['cnic'], rows: [['PG1.0123456789ab.gAAAAA']] },
    encrypted_columns: ['cnic'],
    keys: [{ algorithm: 'fernet', key_id: '0123456789ab' }],
    key_saved: true,
    downloads: {
      protected: {
        url: '/api/v1/jobs/b/protected',
        filename: 'sample.encrypted.csv',
        size_bytes: 900,
      },
      key: { url: '/api/v1/jobs/b/key', filename: 'sample.key', size_bytes: 45 },
      audit: { url: '/api/v1/jobs/b/audit', filename: 'sample.audit.json', size_bytes: 2000 },
    },
    file_expires_at: '2026-11-01T11:00:00+00:00',
    ...overrides,
  };
}

export function makeHistoryEntry(overrides: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    entry_id: 'c'.repeat(32),
    created_at: '2026-11-01T09:00:00+00:00',
    source_name: 'students.csv',
    output_name: 'students.encrypted.csv',
    format: 'csv',
    rows: 3,
    columns: 8,
    keys: [
      { algorithm: 'fernet', key_id: '0123456789ab' },
      { algorithm: 'rsa', key_id: 'ba9876543210' },
    ],
    encrypted_columns: ['name', 'cnic'],
    treatments: [
      { column: 'name', method: 'fernet' },
      { column: 'cnic', method: 'rsa' },
    ],
    risk_before: { score: 95, level: 'critical' },
    risk_after: { score: 15, level: 'low' },
    key_url: `/api/v1/history/${'c'.repeat(32)}/key`,
    ...overrides,
  };
}

export function makeVaultStatus(overrides: Partial<VaultStatus> = {}): VaultStatus {
  return {
    configured: false,
    passkeys: 0,
    password: false,
    unlocked: false,
    expires_at: null,
    ...overrides,
  };
}
