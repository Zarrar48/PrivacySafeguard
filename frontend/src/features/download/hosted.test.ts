import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BrowserVault, installBrowserVault, memoryRecords } from '@/features/vault';
import { api } from '@/lib/apiClient';
import { makeResult } from '@/test/factories';

import { historyEntryFor, rememberKeys } from './api/jobs';

const KEY_FILE = JSON.stringify({
  format: 'privacyguard-keys',
  version: 1,
  keys: [{ algorithm: 'fernet', key_id: '0123456789ab', key: 'synthetic-key' }],
});

let vault: BrowserVault;

beforeEach(() => {
  vi.stubEnv('VITE_HOSTED', 'true');
  vault = new BrowserVault(memoryRecords());
  installBrowserVault(vault);
});

afterEach(() => {
  vi.unstubAllEnvs();
  installBrowserVault(null);
});

describe('hosted encryption', () => {
  it('builds a history entry from an encryption result', () => {
    const entry = historyEntryFor(makeResult(), 'students.csv', '2026-12-01T09:00:00Z');
    expect(entry).toMatchObject({
      entry_id: 'b'.repeat(32),
      source_name: 'students.csv',
      output_name: 'sample.encrypted.csv',
      columns: 1,
      treatments: [{ column: 'cnic', method: 'fernet' }],
      risk_before: { score: 95, level: 'critical' },
      key_url: '',
    });
  });

  it('saves the new keys in this browser', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: KEY_FILE });
    expect(await rememberKeys(makeResult(), 'students.csv')).toBe(true);
    const { token } = await vault.setPassword(null, 'synthetic password');
    expect(await vault.keyFile(token, 'b'.repeat(32))).toBe(KEY_FILE);
  });

  it('reports a failed save instead of throwing', async () => {
    vi.spyOn(api, 'get').mockRejectedValue(new Error('offline'));
    expect(await rememberKeys(makeResult(), 'students.csv')).toBe(false);
  });

  it('has nothing to save when no column was encrypted', async () => {
    const get = vi.spyOn(api, 'get');
    expect(
      await rememberKeys(
        makeResult({ downloads: { ...makeResult().downloads, key: null } }),
        'a.csv',
      ),
    ).toBe(false);
    expect(get).not.toHaveBeenCalled();
  });
});
