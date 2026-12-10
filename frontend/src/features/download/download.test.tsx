import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useWorkflow } from '@/features/workflow';
import { ApiError, api } from '@/lib/apiClient';
import * as download from '@/lib/download';
import { makeAnalysis, makeFile, makeResult } from '@/test/factories';
import { renderWithProviders } from '@/test/render';

import { DownloadCenter, EncryptPanel, KeyVault } from './index';

const KEY = 'a'.repeat(43) + '=';

beforeEach(() => {
  useWorkflow.getState().reset();
  useWorkflow.getState().setFile(makeFile());
  useWorkflow.getState().setAnalysis(makeAnalysis());
});

describe('EncryptPanel', () => {
  it('describes the outputs and names the ciphers in use', () => {
    useWorkflow.getState().setPolicy('cnic', { method: 'rsa' });
    renderWithProviders(<EncryptPanel />);
    expect(screen.getByText(/3 columns will be encrypted with Fernet, RSA\./)).toBeInTheDocument();
    expect(screen.getByText('Protected file')).toBeInTheDocument();
    expect(screen.getByText('Key (.key)')).toBeInTheDocument();
    expect(screen.queryByText(/there is no key/)).not.toBeInTheDocument();
  });

  it('says when nothing will be encrypted', () => {
    for (const column of ['name', 'cnic', 'age']) {
      useWorkflow.getState().setPolicy(column, { method: 'none' });
    }
    renderWithProviders(<EncryptPanel />);
    expect(screen.getByText(/the file stays as it is and there is no key/)).toBeInTheDocument();
  });

  it('encrypts and moves to the download step', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: makeResult() });
    renderWithProviders(<EncryptPanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Encrypt and create files' }));
    await waitFor(() => {
      expect(useWorkflow.getState().step).toBe('download');
    });
    expect(post).toHaveBeenCalledWith(
      `/api/v1/files/${'a'.repeat(32)}/process-encrypt`,
      expect.objectContaining({
        policy: expect.arrayContaining([{ column: 'cnic', method: 'fernet' }]),
      }),
    );
    expect(useWorkflow.getState().result?.job_id).toBe('b'.repeat(32));
  });

  it('shows progress while encrypting', async () => {
    vi.spyOn(api, 'post').mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<EncryptPanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Encrypt and create files' }));
    expect(await screen.findByRole('progressbar', { name: 'Encrypting' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Encrypt and create files' })).toBeDisabled();
  });

  it('offers a retry for transient errors', async () => {
    vi.spyOn(api, 'post').mockRejectedValue(
      new ApiError('internal_error', 'An unexpected error occurred.', 500, 'r1'),
    );
    renderWithProviders(<EncryptPanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Encrypt and create files' }));
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('offers a fresh start when the upload is gone', async () => {
    vi.spyOn(api, 'post').mockRejectedValue(
      new ApiError('file_not_found', 'The file was not found.', 404, null),
    );
    renderWithProviders(<EncryptPanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Encrypt and create files' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Start over' }));
    expect(useWorkflow.getState().file).toBeNull();
  });
});

describe('KeyVault', () => {
  const props = {
    keys: [
      { algorithm: 'fernet' as const, key_id: '0123456789ab' },
      { algorithm: 'saes' as const, key_id: 'ba9876543210' },
    ],
    saved: true,
    lockName: 'Windows Hello',
    filename: 'sample.key',
  };

  it('keeps the key hidden until asked and copies it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    renderWithProviders(<KeyVault keyText={KEY} loading={false} {...props} />);
    expect(screen.queryByText(KEY)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show key' }));
    expect(screen.getByText(KEY)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Copy key' }));
    expect(writeText).toHaveBeenCalledWith(KEY);
    expect(screen.getByText(/different channel/)).toBeInTheDocument();
  });

  it('downloads the key from memory without another request', async () => {
    const save = vi.spyOn(download, 'saveBlob').mockImplementation(() => undefined);
    const get = vi.spyOn(api, 'get');
    renderWithProviders(<KeyVault keyText={KEY} loading={false} {...props} />);
    await userEvent.click(screen.getByRole('button', { name: 'Download sample.key' }));
    expect(save).toHaveBeenCalledWith(expect.any(Blob), 'sample.key');
    expect(get).not.toHaveBeenCalled();
  });

  it('lists every key, says they are saved for good and links to the history', () => {
    renderWithProviders(<KeyVault keyText={KEY} loading={false} {...props} />);
    expect(screen.getByText('Decryption keys (2)')).toBeInTheDocument();
    const keys = screen.getByRole('list', { name: 'Keys in this file' });
    expect(keys).toHaveTextContent('Fernet 0123456789ab');
    expect(keys).toHaveTextContent('S-AES ba9876543210');
    expect(screen.getByRole('link', { name: 'key history' })).toHaveAttribute('href', '/history');
    expect(screen.getByText(/It never expires; unlock with Windows Hello/)).toBeInTheDocument();
    expect(screen.queryByText(/expires in/i)).not.toBeInTheDocument();
  });

  it('shows a loading state and an error', () => {
    const { rerender } = renderWithProviders(
      <KeyVault keyText={undefined} loading {...props} saved={false} />,
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'key history' })).not.toBeInTheDocument();
    rerender(
      <KeyVault
        keyText={undefined}
        loading={false}
        errorMessage="This item has expired and was removed."
        {...props}
        saved={false}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('This item has expired');
    expect(screen.getByRole('button', { name: 'Download sample.key' })).toBeDisabled();
  });
});

describe('DownloadCenter', () => {
  it('reports the risk drop, fetches the key once and offers every file', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: `${KEY}\n` });
    renderWithProviders(<DownloadCenter result={makeResult()} />);
    expect(screen.getByText('Risk dropped from 95 (Critical) to 15 (Low).')).toBeInTheDocument();
    expect(screen.getByText('PROTECTED')).toBeInTheDocument();
    expect(screen.getByText('Protected file (CSV)')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Download sample.encrypted.csv' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Encrypted columns' })).toHaveTextContent('cnic');
    expect(screen.getByRole('button', { name: 'Download sample.audit.json' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Download sample.key' })).toBeEnabled();
    });
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith('/api/v1/jobs/b/key', { responseType: 'text' });
  });

  it('downloads the protected file through the API', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: KEY });
    const fetchFile = vi.spyOn(download, 'downloadFromApi').mockResolvedValue(undefined);
    renderWithProviders(<DownloadCenter result={makeResult()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Download sample.encrypted.csv' }));
    expect(fetchFile).toHaveBeenCalledWith('/api/v1/jobs/b/protected', 'sample.encrypted.csv');
  });

  it('explains when nothing was encrypted and asks for no key', () => {
    const get = vi.spyOn(api, 'get');
    const result = makeResult({
      encrypted_columns: [],
      keys: [],
      key_saved: false,
      downloads: { ...makeResult().downloads, key: null },
    });
    renderWithProviders(<DownloadCenter result={result} />);
    expect(screen.getByText('No key for this file')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\.key$/ })).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it('purges after confirmation and starts over', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: KEY });
    const del = vi.spyOn(api, 'delete').mockResolvedValue({ data: null });
    useWorkflow.getState().setResult(makeResult());
    renderWithProviders(<DownloadCenter result={makeResult()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Purge now' }));
    expect(screen.getByRole('dialog', { name: 'Purge these files now?' })).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: 'Purge now' }).at(-1)!);
    await waitFor(() => {
      expect(del).toHaveBeenCalledWith(`/api/v1/jobs/${'b'.repeat(32)}`);
    });
    await waitFor(() => {
      expect(useWorkflow.getState().result).toBeNull();
    });
  });

  it('starts over without deleting anything on the server', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: KEY });
    const del = vi.spyOn(api, 'delete');
    useWorkflow.getState().setResult(makeResult());
    renderWithProviders(<DownloadCenter result={makeResult()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(useWorkflow.getState().file).toBeNull();
    expect(del).not.toHaveBeenCalled();
  });
});
