import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { api } from '@/lib/apiClient';
import { ApiError } from '@/lib/apiClient';
import { renderWithProviders } from '@/test/render';
import type { AuditReportData } from '@/types/api';

import { AuditPanel, AuditReport } from './index';

const REPORT: AuditReportData = {
  schema_version: 1,
  job_id: 'b'.repeat(32),
  created_at: '2026-11-01T09:00:00+00:00',
  app: { name: 'PrivacyGuard', version: '1.0.0' },
  source: { filename: 'sample.csv', format: 'csv', sheet: null, rows: 3, columns: 8 },
  detection: [
    {
      column: 'cnic',
      entity_type: 'PK_CNIC',
      category: 'critical_identifier',
      confidence: 0.99,
      occurrences: 3,
      masked_sample: '3****-*******-*',
    },
  ],
  risk: { before: { score: 95, level: 'critical' }, after: { score: 27, level: 'medium' } },
  policy: [
    {
      column: 'cnic',
      entity_type: 'PK_CNIC',
      method: 'mask',
      requested_method: 'mask',
      fell_back_to_redact: false,
      params: {},
      salted: null,
    },
    {
      column: 'email',
      entity_type: 'EMAIL_ADDRESS',
      method: 'hash',
      requested_method: 'hash',
      fell_back_to_redact: false,
      params: {},
      salted: false,
    },
    {
      column: 'name',
      entity_type: 'PERSON',
      method: 'redact',
      requested_method: 'generalize',
      fell_back_to_redact: true,
      params: {},
      salted: null,
    },
  ],
  encryption: {
    algorithm: 'Fernet (AES-128-CBC + HMAC-SHA256)',
    compression: 'zlib',
    payload_sha256: 'f'.repeat(64),
    key_expires_at: '2026-11-01T10:00:00+00:00',
    file_expires_at: '2026-11-01T11:00:00+00:00',
  },
  controls: { formula_cells_neutralized: 2 },
};

describe('AuditReport', () => {
  it('summarizes the source, risk, detection, policy and encryption', () => {
    renderWithProviders(<AuditReport report={REPORT} />);
    expect(screen.getByText(/Risk before:/)).toHaveTextContent(
      'Risk before: 95 (Critical). Risk after: 27 (Medium).',
    );
    expect(screen.getByText('3****-*******-*')).toBeInTheDocument();
    expect(screen.getByText('Fernet (AES-128-CBC + HMAC-SHA256)')).toBeInTheDocument();
    expect(screen.getByText('f'.repeat(64))).toBeInTheDocument();
    expect(screen.getByText(/2 cells that start with/)).toBeInTheDocument();
  });

  it('flags unsalted hashes and generalize fallbacks in the policy table', () => {
    renderWithProviders(<AuditReport report={REPORT} />);
    const table = screen.getByRole('table', { name: 'Protection applied per column' });
    expect(within(table).getByText('Unsalted')).toBeInTheDocument();
    expect(within(table).getByText(/Generalize was not available/)).toBeInTheDocument();
  });

  it('says so when no formulas were neutralized or nothing was detected', () => {
    renderWithProviders(
      <AuditReport
        report={{ ...REPORT, detection: [], controls: { formula_cells_neutralized: 0 } }}
      />,
    );
    expect(screen.getByText('No sensitive columns were detected.')).toBeInTheDocument();
    expect(screen.getByText('No spreadsheet formulas needed neutralizing.')).toBeInTheDocument();
  });
});

describe('AuditPanel', () => {
  it('loads the audit from the job download link', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: REPORT });
    renderWithProviders(<AuditPanel jobId="b" url="/api/v1/jobs/b/audit" />);
    expect(await screen.findByRole('region', { name: 'Encryption' })).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/api/v1/jobs/b/audit');
  });

  it('shows an error with a retry', async () => {
    vi.spyOn(api, 'get').mockRejectedValue(
      new ApiError('expired', 'This item has expired and was removed.', 410, 'rid'),
    );
    renderWithProviders(<AuditPanel jobId="b" url="/api/v1/jobs/b/audit" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This item has expired and was removed.',
    );
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
