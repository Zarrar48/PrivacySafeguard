import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { clearVaultSession } from '@/features/vault';
import { ApiError, api } from '@/lib/apiClient';
import * as download from '@/lib/download';
import { makeVaultStatus } from '@/test/factories';
import { renderWithProviders } from '@/test/render';
import type { DecryptResponse } from '@/types/api';

import { DecryptPanel, LockIndicator } from './index';

const KEY = 'a'.repeat(43) + '=';
const RESULT: DecryptResponse = {
  job_id: 'c'.repeat(32),
  filename: 'sample.decrypted.csv',
  format: 'csv',
  row_count: 3,
  columns: ['name', 'cnic', 'city'],
  decrypted_columns: ['name', 'cnic'],
  decrypted_cells: 6,
  preview: {
    columns: ['name', 'cnic', 'city'],
    rows: [['Ayesha Khan', '35202-1234567-1', 'Lahore']],
  },
  expires_at: '2026-11-01T11:00:00+00:00',
  download: {
    url: '/api/v1/jobs/c/decrypted',
    filename: 'sample.decrypted.csv',
    size_bytes: null,
  },
};
const DROP_FILE = 'Drop the encrypted file';
const RESTORED = 'Restored 6 values in 2 columns across 3 rows.';

function encrypted(): File {
  return new File(['name,cnic\nPG1.0123456789ab.gAAAAA,\n'], 'sample.encrypted.csv', {
    type: 'text/csv',
  });
}

beforeEach(() => {
  clearVaultSession();
});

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
    await userEvent.upload(screen.getByLabelText(DROP_FILE), encrypted());
    expect(button).toBeDisabled();
    await userEvent.click(screen.getByRole('tab', { name: 'Paste key' }));
    await userEvent.type(screen.getByLabelText('Key text'), KEY);
    expect(button).toBeEnabled();
    expect(screen.getByRole('img', { name: 'Ready to decrypt' })).toBeInTheDocument();
  });

  it('decrypts with a pasted key and shows the restored values', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: RESULT });
    renderWithProviders(<DecryptPanel />);
    await userEvent.upload(screen.getByLabelText(DROP_FILE), encrypted());
    await userEvent.click(screen.getByRole('tab', { name: 'Paste key' }));
    await userEvent.type(screen.getByLabelText('Key text'), `${KEY}\n`);
    await userEvent.click(screen.getByRole('button', { name: 'Decrypt' }));
    expect(await screen.findByText(RESTORED)).toBeInTheDocument();
    const form = post.mock.calls[0]?.[1] as FormData;
    expect(form.get('key')).toBe(KEY);
    expect(form.get('key_file')).toBeNull();
    expect(form.get('use_saved_key')).toBeNull();
    expect(screen.getByText(/back to their original values/)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Decrypted preview' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Decrypted' })).toBeInTheDocument();
  });

  it('decrypts with a key file', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: RESULT });
    renderWithProviders(<DecryptPanel />);
    await userEvent.upload(screen.getByLabelText(DROP_FILE), encrypted());
    await userEvent.upload(
      screen.getByLabelText('Drop the .key file'),
      new File([KEY], 'sample.key', { type: 'text/plain' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Decrypt' }));
    await screen.findByText(RESTORED);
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
    await userEvent.upload(screen.getByLabelText(DROP_FILE), encrypted());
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
    await userEvent.upload(screen.getByLabelText(DROP_FILE), encrypted());
    await userEvent.click(screen.getByRole('tab', { name: 'Paste key' }));
    await userEvent.type(screen.getByLabelText('Key text'), KEY);
    await userEvent.click(screen.getByRole('button', { name: 'Decrypt' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Download sample.decrypted.csv' }),
    );
    expect(fetchFile).toHaveBeenCalledWith('/api/v1/jobs/c/decrypted', 'sample.decrypted.csv');
    await waitFor(() => {
      expect(screen.getByText(/removed from the server/)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Download sample.decrypted.csv' })).toBeDisabled();
  });

  it('lets the user decrypt another file', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({ data: RESULT });
    renderWithProviders(<DecryptPanel />);
    await userEvent.upload(screen.getByLabelText(DROP_FILE), encrypted());
    await userEvent.click(screen.getByRole('tab', { name: 'Paste key' }));
    await userEvent.type(screen.getByLabelText('Key text'), KEY);
    await userEvent.click(screen.getByRole('button', { name: 'Decrypt' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Decrypt another file' }));
    expect(screen.getByRole('button', { name: 'Decrypt' })).toBeDisabled();
  });

  it('rejects files that are not tables', async () => {
    renderWithProviders(<DecryptPanel />);
    const user = userEvent.setup({ applyAccept: false });
    await user.upload(
      screen.getByLabelText(DROP_FILE),
      new File(['x'], 'old.pguard', { type: 'application/octet-stream' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only .csv, .tsv, .txt, .xlsx and .xls files are supported.',
    );
  });

  it('uses a saved key after the history is unlocked', async () => {
    const unlocked = makeVaultStatus({ configured: true, password: true, unlocked: true });
    const locked = makeVaultStatus({ configured: true, password: true });
    const get = vi.spyOn(api, 'get').mockImplementation((_, config) =>
      Promise.resolve({
        data: config?.headers && 'Authorization' in config.headers ? unlocked : locked,
      }),
    );
    const grant = {
      token: 't'.repeat(43),
      expires_at: new Date(Date.now() + 600_000).toISOString(),
    };
    const post = vi
      .spyOn(api, 'post')
      .mockImplementation((url) =>
        Promise.resolve({ data: url === '/api/v1/decrypt' ? RESULT : grant }),
      );
    renderWithProviders(<DecryptPanel />);
    await userEvent.upload(screen.getByLabelText(DROP_FILE), encrypted());
    await userEvent.click(screen.getByRole('tab', { name: 'Saved key' }));
    expect(screen.getByRole('button', { name: 'Decrypt' })).toBeDisabled();
    await userEvent.type(await screen.findByLabelText('Password'), 'correct horse');
    await userEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(await screen.findByText(/picks the saved key that matches/)).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/api/v1/vault/unlock/password', {
      password: 'correct horse',
    });
    await userEvent.click(screen.getByRole('button', { name: 'Decrypt' }));
    await screen.findByText(RESTORED);
    const [url, form, config] = post.mock.calls.at(-1) ?? [];
    expect(url).toBe('/api/v1/decrypt');
    expect((form as FormData).get('use_saved_key')).toBe('true');
    expect(config).toEqual({ headers: { Authorization: `Bearer ${grant.token}` } });
    expect(get).toHaveBeenCalled();
  });

  it('locks again when the server says the session is gone', async () => {
    vi.spyOn(api, 'get').mockImplementation((_, config) =>
      Promise.resolve({
        data: makeVaultStatus({
          configured: true,
          password: true,
          unlocked: Boolean(config?.headers && 'Authorization' in config.headers),
        }),
      }),
    );
    vi.spyOn(api, 'post').mockImplementation((url) =>
      url === '/api/v1/decrypt'
        ? Promise.reject(
            new ApiError('vault_locked', 'Unlock your key history to continue.', 401, null),
          )
        : Promise.resolve({
            data: {
              token: 'x'.repeat(43),
              expires_at: new Date(Date.now() + 600_000).toISOString(),
            },
          }),
    );
    renderWithProviders(<DecryptPanel />);
    await userEvent.upload(screen.getByLabelText(DROP_FILE), encrypted());
    await userEvent.click(screen.getByRole('tab', { name: 'Saved key' }));
    await userEvent.type(await screen.findByLabelText('Password'), 'correct horse');
    await userEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    await screen.findByText(/picks the saved key that matches/);
    await userEvent.click(screen.getByRole('button', { name: 'Decrypt' }));
    expect(await screen.findByText('Unlock your key history to continue.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Decrypt' })).toBeDisabled();
  });
});
