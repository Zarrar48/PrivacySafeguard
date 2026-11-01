import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiError, api } from '@/lib/apiClient';
import * as download from '@/lib/download';
import { renderWithProviders } from '@/test/render';
import type { DecryptResponse } from '@/types/api';

import { DecryptPanel, LockIndicator } from './index';

const KEY = 'a'.repeat(43) + '=';
const RESULT: DecryptResponse = {
  job_id: 'c'.repeat(32),
  filename: 'sample.csv',
  format: 'csv',
  row_count: 3,
  columns: ['name', 'cnic'],
  preview: { columns: ['name', 'cnic'], rows: [['USER_001', '35202-*******-*']] },
  expires_at: '2026-11-01T11:00:00+00:00',
  download: { url: '/api/v1/jobs/c/decrypted', filename: 'sample.csv', size_bytes: null },
};

function pguard(): File {
  return new File(['PGUARD1\n'], 'sample.pguard', { type: 'application/octet-stream' });
}

describe('LockIndicator', () => {
  it.each([
    ['idle', 'Waiting for the file and the key'],
    ['ready', 'Ready to decrypt'],
    ['working', 'Decrypting'],
    ['unlocked', 'Decrypted'],
    ['failed', 'Decryption failed'],
  ] as const)('describes the %s state', (state, label) => {
    renderWithProviders(<LockIndicator state={state} />);
    expect(screen.getByRole('img', { name: label })).toBeInTheDocument();
  });
});

describe('DecryptPanel', () => {
  it('keeps the button disabled until the file and a key are present', async () => {
    renderWithProviders(<DecryptPanel />);
    const button = screen.getByRole('button', { name: 'Decrypt' });
    expect(button).toBeDisabled();
    await userEvent.upload(screen.getByLabelText('Drop the .pguard file'), pguard());
    expect(button).toBeDisabled();
    await userEvent.click(screen.getByRole('tab', { name: 'Paste key' }));
    await userEvent.type(screen.getByLabelText('Key text'), KEY);
    expect(button).toBeEnabled();
    expect(screen.getByRole('img', { name: 'Ready to decrypt' })).toBeInTheDocument();
  });

  it('decrypts with a pasted key and shows the protected dataset', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: RESULT });
    renderWithProviders(<DecryptPanel />);
    await userEvent.upload(screen.getByLabelText('Drop the .pguard file'), pguard());
    await userEvent.click(screen.getByRole('tab', { name: 'Paste key' }));
    await userEvent.type(screen.getByLabelText('Key text'), `${KEY}\n`);
    await userEvent.click(screen.getByRole('button', { name: 'Decrypt' }));
    expect(await screen.findByText('Decrypted 3 rows and 2 columns.')).toBeInTheDocument();
    const form = post.mock.calls[0]?.[1] as FormData;
    expect(form.get('key')).toBe(KEY);
    expect(form.get('key_file')).toBeNull();
    expect(screen.getByText(/not the original/)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Decrypted preview' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Decrypted' })).toBeInTheDocument();
  });

  it('decrypts with a key file', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: RESULT });
    renderWithProviders(<DecryptPanel />);
    await userEvent.upload(screen.getByLabelText('Drop the .pguard file'), pguard());
    await userEvent.upload(
      screen.getByLabelText('Drop the .key file'),
      new File([KEY], 'sample.key', { type: 'text/plain' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Decrypt' }));
    await screen.findByText('Decrypted 3 rows and 2 columns.');
    const form = post.mock.calls[0]?.[1] as FormData;
    expect((form.get('key_file') as File).name).toBe('sample.key');
  });

  it('fails the same way every time, without hinting at the cause', async () => {
    vi.spyOn(api, 'post').mockRejectedValue(
      new ApiError(
        'decryption_failed',
        'Decryption failed. Check the file and the key and try again.',
        400,
        'req77',
      ),
    );
    renderWithProviders(<DecryptPanel />);
    await userEvent.upload(screen.getByLabelText('Drop the .pguard file'), pguard());
    await userEvent.click(screen.getByRole('tab', { name: 'Paste key' }));
    await userEvent.type(screen.getByLabelText('Key text'), 'wrong key');
    await userEvent.click(screen.getByRole('button', { name: 'Decrypt' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Decryption failed. Check the file and the key and try again.');
    expect(alert).not.toHaveTextContent(/wrong key|tamper|corrupt|format/i);
    expect(screen.getByRole('img', { name: 'Decryption failed' })).toBeInTheDocument();
  });

  it('downloads the restored file once and says the server copy is gone', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({ data: RESULT });
    const fetchFile = vi.spyOn(download, 'downloadFromApi').mockResolvedValue(undefined);
    renderWithProviders(<DecryptPanel />);
    await userEvent.upload(screen.getByLabelText('Drop the .pguard file'), pguard());
    await userEvent.click(screen.getByRole('tab', { name: 'Paste key' }));
    await userEvent.type(screen.getByLabelText('Key text'), KEY);
    await userEvent.click(screen.getByRole('button', { name: 'Decrypt' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Download sample.csv' }));
    expect(fetchFile).toHaveBeenCalledWith('/api/v1/jobs/c/decrypted', 'sample.csv');
    await waitFor(() => {
      expect(screen.getByText(/removed from the server/)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Download sample.csv' })).toBeDisabled();
  });

  it('lets the user decrypt another file', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({ data: RESULT });
    renderWithProviders(<DecryptPanel />);
    await userEvent.upload(screen.getByLabelText('Drop the .pguard file'), pguard());
    await userEvent.click(screen.getByRole('tab', { name: 'Paste key' }));
    await userEvent.type(screen.getByLabelText('Key text'), KEY);
    await userEvent.click(screen.getByRole('button', { name: 'Decrypt' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Decrypt another file' }));
    expect(screen.getByRole('button', { name: 'Decrypt' })).toBeDisabled();
  });

  it('rejects files that are not .pguard files', async () => {
    renderWithProviders(<DecryptPanel />);
    const user = userEvent.setup({ applyAccept: false });
    await user.upload(
      screen.getByLabelText('Drop the .pguard file'),
      new File(['x'], 'a.csv', { type: 'text/csv' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Choose a file that ends in .pguard.',
    );
  });
});
