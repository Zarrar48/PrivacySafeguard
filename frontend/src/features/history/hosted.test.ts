import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BrowserVault, installBrowserVault, memoryRecords } from '@/features/vault';
import { api } from '@/lib/apiClient';
import * as download from '@/lib/download';
import { makeHistoryEntry } from '@/test/factories';

import { deleteEntry, downloadSavedKey, listHistory } from './api/history';

const KEY_FILE = '{"format": "privacyguard-keys", "version": 1, "keys": []}';

let vault: BrowserVault;
let token: string;

beforeEach(async () => {
  vi.stubEnv('VITE_HOSTED', 'true');
  vault = new BrowserVault(memoryRecords());
  installBrowserVault(vault);
  await vault.remember(makeHistoryEntry(), KEY_FILE);
  token = (await vault.setPassword(null, 'synthetic password')).token;
});

afterEach(() => {
  vi.unstubAllEnvs();
  installBrowserVault(null);
});

describe('hosted key history', () => {
  it('lists the keys saved in this browser', async () => {
    const get = vi.spyOn(api, 'get');
    const entries = await listHistory(token);
    expect(entries.map((entry) => entry.source_name)).toEqual(['students.csv']);
    expect(get).not.toHaveBeenCalled();
  });

  it('downloads a saved key without the server', async () => {
    const save = vi.spyOn(download, 'saveBlob').mockImplementation(() => undefined);
    await downloadSavedKey(token, makeHistoryEntry());
    const call = save.mock.calls[0];
    if (!call) throw new Error('nothing was saved');
    expect(call[1]).toBe('students.key');
    expect(await call[0].text()).toBe(KEY_FILE);
  });

  it('deletes a saved key without the server', async () => {
    const remove = vi.spyOn(api, 'delete');
    await deleteEntry(token, makeHistoryEntry().entry_id);
    expect(remove).not.toHaveBeenCalled();
    expect(await listHistory(token)).toEqual([]);
  });
});
