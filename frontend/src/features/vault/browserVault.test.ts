import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/apiClient';
import { makeHistoryEntry } from '@/test/factories';

import { BrowserVault, UNLOCK_MS, type Ceremonies } from './model/browserVault';
import { memoryRecords, type VaultRecords } from './model/records';

const PASSWORD = 'correct horse battery';
const NAME = 'payroll-synthetic.csv';

function keyFile(...ids: string[]): string {
  const keys = ids.map((id) => ({ algorithm: 'fernet', key_id: id, key: `secret-${id}` }));
  return JSON.stringify({ format: 'privacyguard-keys', version: 1, keys });
}

function entry(id: string, createdAt: string) {
  return makeHistoryEntry({ entry_id: id, created_at: createdAt, source_name: NAME });
}

interface FakeDevice {
  ceremonies: Ceremonies;
  calls: string[];
}

// A fake authenticator: its PRF output is a hash of its secret and the salt.
function fakeDevice(mode: 'prf' | 'late-prf' | 'none' = 'prf'): FakeDevice {
  const calls: string[] = [];
  const rawId = crypto.getRandomValues(new Uint8Array(16)).buffer;
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const output = async (salt: BufferSource | undefined) => {
    const bytes = new Uint8Array([...secret, ...new Uint8Array(salt as ArrayBuffer)]);
    return crypto.subtle.digest('SHA-256', bytes);
  };
  const credential = (prf: AuthenticationExtensionsPRFOutputs | undefined) =>
    ({ rawId, getClientExtensionResults: () => (prf ? { prf } : {}) }) as PublicKeyCredential;
  return {
    calls,
    ceremonies: {
      create: async (options) => {
        calls.push('create');
        if (mode === 'none') return credential(undefined);
        if (mode === 'late-prf') return credential({ enabled: true });
        return credential({
          results: { first: await output(options.extensions?.prf?.eval?.first) },
        });
      },
      get: async (options) => {
        calls.push('get');
        if (mode === 'none') return credential(undefined);
        return credential({
          results: { first: await output(options.extensions?.prf?.eval?.first) },
        });
      },
    },
  };
}

function vaultWith(records: VaultRecords = memoryRecords(), device = fakeDevice()) {
  let now = Date.parse('2026-12-01T09:00:00Z');
  const vault = new BrowserVault(
    records,
    device.ceremonies,
    () => now,
    () => 'privacyguard.example',
  );
  return {
    vault,
    records,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return error instanceof ApiError ? error.code : 'other';
  }
  return 'none';
}

describe('BrowserVault', () => {
  it('starts without a lock', async () => {
    const { vault } = vaultWith();
    expect(await vault.status(null)).toEqual({
      configured: false,
      passkeys: 0,
      password: false,
      unlocked: false,
      expires_at: null,
    });
  });

  it('saves keys before a lock exists and opens them after a password is set', async () => {
    const { vault } = vaultWith();
    await vault.remember(entry('a'.repeat(32), '2026-12-01T09:00:00Z'), keyFile('aaaaaaaaaaaa'));
    const grant = await vault.setPassword(null, PASSWORD);
    const entries = await vault.list(grant.token);
    expect(entries.map((item) => item.source_name)).toEqual([NAME]);
    expect(await vault.keyFile(grant.token, 'a'.repeat(32))).toBe(keyFile('aaaaaaaaaaaa'));
    expect((await vault.status(grant.token)).unlocked).toBe(true);
  });

  it('keeps nothing readable in browser storage', async () => {
    const { vault, records } = vaultWith();
    await vault.setPassword(null, PASSWORD);
    await vault.remember(entry('b'.repeat(32), '2026-12-01T09:00:00Z'), keyFile('bbbbbbbbbbbb'));
    const stored = JSON.stringify([await records.meta(), await records.entries()]);
    expect(stored).not.toContain(NAME);
    expect(stored).not.toContain('secret-bbbbbbbbbbbb');
    expect(stored).not.toContain(PASSWORD);
    expect((await records.meta())?.pending).toBeNull();
  });

  it('makes one key pair when a save and the first lock happen together', async () => {
    const { vault } = vaultWith();
    const [, grant] = await Promise.all([
      vault.remember(entry('g'.repeat(32), '2026-12-01T09:00:00Z'), keyFile('gggggggggggg')),
      vault.setPassword(null, PASSWORD),
    ]);
    expect((await vault.list(grant.token)).map((item) => item.entry_id)).toEqual(['g'.repeat(32)]);
  });

  it('locks, refuses a wrong password and unlocks with the right one', async () => {
    const { vault } = vaultWith();
    const grant = await vault.setPassword(null, PASSWORD);
    await vault.lock(grant.token);
    expect(await codeOf(vault.list(grant.token))).toBe('vault_locked');
    expect(await codeOf(vault.unlockWithPassword('wrong password'))).toBe('unlock_failed');
    const again = await vault.unlockWithPassword(PASSWORD);
    expect(await vault.list(again.token)).toEqual([]);
  });

  it('locks itself when the unlock expires', async () => {
    const { vault, advance } = vaultWith();
    const grant = await vault.setPassword(null, PASSWORD);
    advance(UNLOCK_MS);
    expect((await vault.status(grant.token)).unlocked).toBe(false);
    expect(await codeOf(vault.list(grant.token))).toBe('vault_locked');
  });

  it('needs an unlock to change a lock that exists', async () => {
    const { vault } = vaultWith();
    await vault.setPassword(null, PASSWORD);
    expect(await codeOf(vault.setPassword(null, 'another password'))).toBe('vault_locked');
    expect(await codeOf(vault.addDevice(null, true, 'Windows Hello'))).toBe('vault_locked');
  });

  it('rejects a short password', async () => {
    const { vault } = vaultWith();
    expect(await codeOf(vault.setPassword(null, 'short'))).toBe('validation_error');
    expect((await vault.status(null)).configured).toBe(false);
  });

  it('merges saved keys newest first without repeats', async () => {
    const { vault } = vaultWith();
    const grant = await vault.setPassword(null, PASSWORD);
    await vault.remember(entry('c'.repeat(32), '2026-12-01T09:00:00Z'), keyFile('cccccccccccc'));
    await vault.remember(
      entry('d'.repeat(32), '2026-12-02T09:00:00Z'),
      keyFile('dddddddddddd', 'cccccccccccc'),
    );
    const merged = JSON.parse(await vault.mergedKeys(grant.token)) as {
      format: string;
      keys: { key_id: string }[];
    };
    expect(merged.format).toBe('privacyguard-keys');
    expect(merged.keys.map((key) => key.key_id)).toEqual(['dddddddddddd', 'cccccccccccc']);
  });

  it('deletes a saved key', async () => {
    const { vault } = vaultWith();
    const grant = await vault.setPassword(null, PASSWORD);
    await vault.remember(entry('e'.repeat(32), '2026-12-01T09:00:00Z'), keyFile('eeeeeeeeeeee'));
    await vault.remove(grant.token, 'e'.repeat(32));
    expect(await vault.list(grant.token)).toEqual([]);
    expect(await codeOf(vault.mergedKeys(grant.token))).toBe('no_saved_keys');
  });
});

describe('BrowserVault device lock', () => {
  it('sets up a device lock and unlocks with it', async () => {
    const device = fakeDevice();
    const { vault } = vaultWith(memoryRecords(), device);
    await vault.remember(entry('f'.repeat(32), '2026-12-01T09:00:00Z'), keyFile('ffffffffffff'));
    const grant = await vault.addDevice(null, true, 'Windows Hello');
    expect(await vault.status(grant.token)).toMatchObject({ configured: true, passkeys: 1 });
    await vault.lock(grant.token);
    const again = await vault.unlockWithDevice();
    expect((await vault.list(again.token)).map((item) => item.entry_id)).toEqual(['f'.repeat(32)]);
  });

  it('asks again when the device gives its secret only on sign-in', async () => {
    const device = fakeDevice('late-prf');
    const { vault } = vaultWith(memoryRecords(), device);
    await vault.addDevice(null, false, 'Security key or phone');
    expect(device.calls).toEqual(['create', 'get']);
  });

  it('refuses a device lock without a secret and keeps the history unlocked', async () => {
    const { vault } = vaultWith(memoryRecords(), fakeDevice('none'));
    expect(await codeOf(vault.addDevice(null, true, 'Windows Hello'))).toBe('device_check_failed');
    expect((await vault.status(null)).configured).toBe(false);
  });

  it('refuses a device it does not know', async () => {
    const records = memoryRecords();
    const { vault } = vaultWith(records);
    await vault.addDevice(null, true, 'Windows Hello');
    const stranger = vaultWith(records, fakeDevice()).vault;
    expect(await codeOf(stranger.unlockWithDevice())).toBe('unlock_failed');
  });
});
