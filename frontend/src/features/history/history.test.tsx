import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { clearVaultSession } from '@/features/vault';
import { api } from '@/lib/apiClient';
import * as download from '@/lib/download';
import { makeHistoryEntry, makeVaultStatus } from '@/test/factories';
import { renderWithProviders } from '@/test/render';

import { keyFilename } from './api/history';
import { HistoryList, HistoryPanel } from './index';

const GRANT = {
  token: 'h'.repeat(43),
  expires_at: new Date(Date.now() + 600_000).toISOString(),
};
const AUTH = { headers: { Authorization: `Bearer ${GRANT.token}` } };

beforeEach(() => {
  clearVaultSession();
});

describe('HistoryList', () => {
  it('shows an empty state', () => {
    renderWithProviders(
      <HistoryList
        entries={[]}
        downloading={null}
        deleting={false}
        onDownload={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByText('No saved keys yet')).toBeInTheDocument();
  });

  it('lists each encryption and asks before deleting a key', async () => {
    const onDownload = vi.fn();
    const onDelete = vi.fn((_, done: () => void) => {
      done();
    });
    const entry = makeHistoryEntry();
    renderWithProviders(
      <HistoryList
        entries={[entry]}
        downloading={null}
        deleting={false}
        onDownload={onDownload}
        onDelete={onDelete}
      />,
    );
    expect(screen.getByRole('heading', { name: 'students.csv' })).toBeInTheDocument();
    expect(screen.getByText('Risk 95 (Critical) to 15 (Low)')).toBeInTheDocument();
    const columns = screen.getByRole('list', { name: 'Encrypted columns of students.csv' });
    expect(
      within(columns)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['name', 'cnic']);
    await userEvent.click(screen.getByRole('button', { name: 'Download students.key' }));
    expect(onDownload).toHaveBeenCalledWith(entry);
    await userEvent.click(
      screen.getByRole('button', { name: 'Delete the saved key for students.csv' }),
    );
    expect(screen.getByRole('dialog', { name: 'Delete this saved key?' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Keep key' }));
    expect(onDelete).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole('button', { name: 'Delete the saved key for students.csv' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Delete key' }));
    expect(onDelete).toHaveBeenCalledWith(entry, expect.any(Function));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('names key files after the source', () => {
    expect(keyFilename({ source_name: 'people.xlsx' })).toBe('people.key');
    expect(keyFilename({ source_name: 'README' })).toBe('README.key');
  });
});

describe('HistoryPanel', () => {
  it('stays locked until unlocked, then loads, downloads and deletes saved keys', async () => {
    const entry = makeHistoryEntry();
    let entries = [entry];
    const get = vi.spyOn(api, 'get').mockImplementation((url, config) => {
      const authorized = Boolean(config?.headers && 'Authorization' in config.headers);
      if (url === '/api/v1/history') return Promise.resolve({ data: { entries } });
      return Promise.resolve({
        data: makeVaultStatus({ configured: true, password: true, unlocked: authorized }),
      });
    });
    vi.spyOn(api, 'post').mockResolvedValue({ data: GRANT });
    const del = vi.spyOn(api, 'delete').mockImplementation(() => {
      entries = [];
      return Promise.resolve({ data: null });
    });
    const fetchFile = vi.spyOn(download, 'downloadFromApi').mockResolvedValue(undefined);
    renderWithProviders(<HistoryPanel />);
    await userEvent.type(await screen.findByLabelText('Password'), 'correct horse');
    expect(get).not.toHaveBeenCalledWith('/api/v1/history', expect.anything());
    await userEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(await screen.findByRole('heading', { name: 'students.csv' })).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/api/v1/history', AUTH);
    await userEvent.click(screen.getByRole('button', { name: 'Download students.key' }));
    expect(fetchFile).toHaveBeenCalledWith(entry.key_url, 'students.key', AUTH.headers);
    await userEvent.click(
      screen.getByRole('button', { name: 'Delete the saved key for students.csv' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Delete key' }));
    expect(del).toHaveBeenCalledWith(`/api/v1/history/${entry.entry_id}`, AUTH);
    expect(await screen.findByText('No saved keys yet')).toBeInTheDocument();
  });
});
