import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { api } from '@/lib/apiClient';
import { ApiError } from '@/lib/apiClient';
import { renderWithProviders } from '@/test/render';
import type { AuditReportData } from '@/types/api';

import { AuditPanel, AuditReport } from './index';

const REPORT: AuditReportData = {
  schema_version: 3,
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
    { column: 'cnic', entity_type: 'PK_CNIC', method: 'rsa' },
    { column: 'email', entity_type: 'EMAIL_ADDRESS', method: 'monoalphabetic' },
    { column: 'name', entity_type: 'PERSON', method: 'none' },
  ],
  encryption: {
    keys: [
      {
        algorithm: 'rsa',
        description: 'RSA-2048 with OAEP and SHA-256',
        key_id: '0123456789ab',
      },
      {
        algorithm: 'monoalphabetic',
        description: 'Substitution over 62 letters and digits',
        key_id: 'ba9876543210',
      },
    ],
    encrypted_columns: ['cnic', 'email'],
    key_saved_to_history: true,
  },
  output: {
    filename: 'sample.encrypted.csv',
    format: 'csv',
    sha256: 'f'.repeat(64),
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
    expect(screen.getByText('RSA-2048 with OAEP and SHA-256')).toBeInTheDocument();
    expect(screen.getByText('f'.repeat(64))).toBeInTheDocument();
    expect(screen.getByText('0123456789ab')).toBeInTheDocument();
    expect(screen.getByText('ba9876543210')).toBeInTheDocument();
    expect(screen.getByText('sample.encrypted.csv')).toBeInTheDocument();
    expect(screen.getByText(/2 cells that start with/)).toBeInTheDocument();
  });

  it('names the cipher per column and flags teaching ciphers', () => {
    renderWithProviders(<AuditReport report={REPORT} />);
    const table = screen.getByRole('table', { name: 'Protection applied per column' });
    expect(within(table).getByText('RSA')).toBeInTheDocument();
    expect(within(table).getByText('Keep')).toBeInTheDocument();
    expect(within(table).getAllByText('Teaching cipher')).toHaveLength(1);
  });

  it('says when nothing was encrypted', () => {
    const encryption = { keys: [], encrypted_columns: [], key_saved_to_history: false };
    renderWithProviders(<AuditReport report={{ ...REPORT, encryption }} />);
    expect(screen.getByText('No key, nothing was encrypted.')).toBeInTheDocument();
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
