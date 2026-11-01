import type {
  AnalyzeResponse,
  AppliedPolicy,
  DetectedEntity,
  FileSummary,
  ProcessEncryptResponse,
  Risk,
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
      { column: 'name', method: 'pseudonymize', params: {} },
      { column: 'cnic', method: 'mask', params: {} },
      { column: 'age', method: 'generalize', params: {} },
    ],
    ...overrides,
  };
}

export function makeApplied(overrides: Partial<AppliedPolicy> = {}): AppliedPolicy {
  return {
    column: 'cnic',
    entity_type: 'PK_CNIC',
    requested_method: 'mask',
    applied_method: 'mask',
    params: {},
    fallback: false,
    salted: null,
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
    risk_before: makeRisk(95, 'critical'),
    risk_after: makeRisk(27, 'medium'),
    policy_applied: [makeApplied()],
    protected_preview: { columns: ['cnic'], rows: [['35202-*******-*']] },
    downloads: {
      encrypted: { url: '/api/v1/jobs/b/encrypted', filename: 'sample.pguard', size_bytes: 900 },
      key: { url: '/api/v1/jobs/b/key', filename: 'sample.key', size_bytes: 45 },
      audit: { url: '/api/v1/jobs/b/audit', filename: 'sample.audit.json', size_bytes: 2000 },
    },
    key_expires_at: '2026-11-01T10:00:00+00:00',
    file_expires_at: '2026-11-01T11:00:00+00:00',
    ...overrides,
  };
}
