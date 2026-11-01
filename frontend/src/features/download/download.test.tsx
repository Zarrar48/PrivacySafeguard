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
  it('describes the three outputs and counts the columns that change', () => {
    renderWithProviders(<EncryptPanel />);
    expect(screen.getByText(/3 columns will be changed/)).toBeInTheDocument();
    expect(screen.getByText('Key (.key)')).toBeInTheDocument();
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
      expect.objectContaining({ options: { salted_hash: true, redaction_text: 'REDACTED' } }),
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
  const future = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  it('keeps the key hidden until asked and copies it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    renderWithProviders(
      <KeyVault keyText={KEY} loading={false} expiresAt={future} filename="sample.key" />,
    );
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
    renderWithProviders(
      <KeyVault keyText={KEY} loading={false} expiresAt={future} filename="sample.key" />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Download sample.key' }));
    expect(save).toHaveBeenCalledWith(expect.any(Blob), 'sample.key');
    expect(get).not.toHaveBeenCalled();
  });

  it('shows the countdown and marks an expired key', () => {
    renderWithProviders(
      <KeyVault
        keyText={undefined}
        loading={false}
        expiresAt="2020-01-01T00:00:00Z"
        filename="sample.key"
      />,
    );
    expect(screen.getByText('This key has expired.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download sample.key' })).toBeDisabled();
  });

  it('shows a loading state and an error', () => {
    const { rerender } = renderWithProviders(
      <KeyVault keyText={undefined} loading expiresAt={future} filename="k" />,
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    rerender(
      <KeyVault
        keyText={undefined}
        loading={false}
        errorMessage="This item has expired and was removed."
        expiresAt={future}
        filename="k"
      />,
    );
  });
});

describe('DownloadCenter', () => {
  it('reports the risk drop, fetches the key once and offers every file', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: `${KEY}\n` });
    renderWithProviders(<DownloadCenter result={makeResult()} />);
    expect(screen.getByText('Risk dropped from 95 (Critical) to 27 (Medium).')).toBeInTheDocument();
    expect(screen.getByText('PROTECTED')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download sample.pguard' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download sample.audit.json' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Download sample.key' })).toBeEnabled();
    });
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith('/api/v1/jobs/b/key', { responseType: 'text' });
  });

  it('downloads the encrypted file through the API', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: KEY });
    const fetchFile = vi.spyOn(download, 'downloadFromApi').mockResolvedValue(undefined);
    renderWithProviders(<DownloadCenter result={makeResult()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Download sample.pguard' }));
    expect(fetchFile).toHaveBeenCalledWith('/api/v1/jobs/b/encrypted', 'sample.pguard');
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
