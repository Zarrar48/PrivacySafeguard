import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BrowserVault, installBrowserVault, memoryRecords } from '@/features/vault';
import { api } from '@/lib/apiClient';
import { makeHistoryEntry } from '@/test/factories';

import { decryptFile } from './api/decrypt';

const KEY_FILE = JSON.stringify({
  format: 'privacyguard-keys',
  version: 1,
  keys: [{ algorithm: 'fernet', key_id: '0123456789ab', key: 'synthetic-key' }],
});

beforeEach(() => {
  vi.stubEnv('VITE_HOSTED', 'true');
});

afterEach(() => {
  vi.unstubAllEnvs();
  installBrowserVault(null);
});

describe('hosted decryption', () => {
  it('sends the keys saved in this browser as a key file', async () => {
    const vault = new BrowserVault(memoryRecords());
    installBrowserVault(vault);
    await vault.remember(makeHistoryEntry(), KEY_FILE);
    const { token } = await vault.setPassword(null, 'synthetic password');
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} });
    await decryptFile(new File(['x'], 'students.encrypted.csv'), { source: 'saved', token });
    const call = post.mock.calls[0];
    if (!call) throw new Error('nothing was sent');
    const form = call[1] as FormData;
    expect(form.get('use_saved_key')).toBeNull();
    const keyFile = form.get('key_file');
    if (!(keyFile instanceof Blob)) throw new Error('no key file');
    expect(JSON.parse(await keyFile.text())).toMatchObject({ format: 'privacyguard-keys' });
    expect(call[2]).toEqual({ headers: {} });
  });
});
