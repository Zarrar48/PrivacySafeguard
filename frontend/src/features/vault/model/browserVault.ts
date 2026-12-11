import { ApiError } from '@/lib/apiClient';
import type { HistoryEntry, UnlockGrant, VaultStatus } from '@/types/api';

import type { VaultMeta, VaultRecords } from './records';
import {
  bytesText,
  importPrivateKey,
  newKeyPair,
  passwordKey,
  PASSWORD_ITERATIONS,
  randomBytes,
  randomText,
  rawKey,
  seal,
  type Sealed,
  secretKey,
  sealForKey,
  textBytes,
  unseal,
  unsealWithKey,
} from './sealing';
import { fromBase64Url, toBase64Url } from './webauthn';

export const UNLOCK_MS = 10 * 60_000;
export const MAX_MERGED_KEY_BYTES = 1_000_000;
const DEVICE_INFO = 'privacyguard-browser-vault-device';
const KEY_FILE_FORMAT = 'privacyguard-keys';
const CEREMONY_MS = 60_000;

export interface Ceremonies {
  create: (options: PublicKeyCredentialCreationOptions) => Promise<PublicKeyCredential>;
  get: (options: PublicKeyCredentialRequestOptions) => Promise<PublicKeyCredential>;
}

interface SavedKey {
  algorithm: string;
  key_id: string;
  key: string;
}

interface Payload {
  entry: HistoryEntry;
  keyFile: string;
}

interface OpenVault {
  token: string;
  expiresAt: number;
  secret: ArrayBuffer;
  privateKey: CryptoKey;
}

// --- Errors ---
const locked = () =>
  new ApiError('vault_locked', 'Unlock your key history to continue.', 401, null);
const failed = () => new ApiError('unlock_failed', 'Verification failed. Try again.', 401, null);
const notSetUp = () => new ApiError('unlock_not_set_up', 'Set up device unlock first.', 409, null);
const noPrf = () =>
  new ApiError(
    'device_check_failed',
    'This device lock cannot protect keys kept in the browser. Use a password instead.',
    0,
    null,
  );

function prfResult(credential: PublicKeyCredential): ArrayBuffer | null {
  const first = credential.getClientExtensionResults().prf?.results?.first;
  if (!first) return null;
  if (!ArrayBuffer.isView(first)) return first;
  const end = first.byteOffset + first.byteLength;
  return first.buffer.slice(first.byteOffset, end);
}

export const browserCeremonies: Ceremonies = {
  create: async (options) => {
    const credential = await navigator.credentials.create({ publicKey: options });
    if (!(credential instanceof PublicKeyCredential)) throw new DOMException('', 'NotAllowedError');
    return credential;
  },
  get: async (options) => {
    const credential = await navigator.credentials.get({ publicKey: options });
    if (!(credential instanceof PublicKeyCredential)) throw new DOMException('', 'NotAllowedError');
    return credential;
  },
};

// The key history of a hosted build: it never leaves this browser.
export class BrowserVault {
  private open: OpenVault | null = null;
  private creating: Promise<VaultMeta> | null = null;

  constructor(
    private readonly records: VaultRecords,
    private readonly ceremonies: Ceremonies = browserCeremonies,
    private readonly now: () => number = Date.now,
    private readonly host: () => string = () => window.location.hostname,
  ) {}

  // --- Status ---
  async status(token: string | null): Promise<VaultStatus> {
    const meta = await this.records.meta();
    const session = this.active(token);
    return {
      configured: meta !== null && (meta.password !== null || meta.devices.length > 0),
      passkeys: meta?.devices.length ?? 0,
      password: Boolean(meta?.password),
      unlocked: session !== null,
      expires_at: session ? new Date(session.expiresAt).toISOString() : null,
    };
  }

  lock(token: string): Promise<void> {
    if (this.open?.token === token) this.open = null;
    return Promise.resolve();
  }

  // --- Password ---
  async setPassword(token: string | null, password: string): Promise<UnlockGrant> {
    if (password.length < 8 || password.length > 128) {
      throw new ApiError('validation_error', 'Use a password of 8 to 128 characters.', 422, null);
    }
    const { meta, secret } = await this.setupSecret(token);
    const salt = randomText(16);
    const key = await passwordKey(password, salt, PASSWORD_ITERATIONS);
    const lock = { salt, iterations: PASSWORD_ITERATIONS, sealed: await seal(key, secret) };
    await this.records.saveMeta({ ...meta, password: lock, pending: null });
    return this.grant(secret);
  }

  async unlockWithPassword(password: string): Promise<UnlockGrant> {
    const meta = await this.records.meta();
    if (!meta?.password) throw notSetUp();
    const { salt, iterations, sealed } = meta.password;
    const secret = await unseal(await passwordKey(password, salt, iterations), sealed).catch(() => {
      throw failed();
    });
    return this.grant(secret);
  }

  // --- Device lock ---
  async addDevice(
    token: string | null,
    platformOnly: boolean,
    label: string,
  ): Promise<UnlockGrant> {
    const { meta, secret } = await this.setupSecret(token);
    const credential = await this.ceremonies.create({
      rp: { name: 'PrivacyGuard', id: this.host() },
      user: {
        id: randomBytes(16),
        name: 'PrivacyGuard key history',
        displayName: 'PrivacyGuard key history',
      },
      challenge: randomBytes(32),
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: platformOnly ? 'platform' : undefined,
        residentKey: 'preferred',
        userVerification: 'required',
      },
      excludeCredentials: meta.devices.map((device) => this.descriptor(device.id)),
      timeout: CEREMONY_MS,
      extensions: { prf: { eval: { first: fromBase64Url(meta.prfSalt) } } },
    });
    const id = toBase64Url(credential.rawId);
    const output = prfResult(credential) ?? prfResult(await this.assert(meta, [id]));
    if (!output) throw noPrf();
    const sealed = await seal(await secretKey(output, DEVICE_INFO), secret);
    const devices = [...meta.devices, { id, label, sealed }];
    await this.records.saveMeta({ ...meta, devices, pending: null });
    return this.grant(secret);
  }

  async unlockWithDevice(): Promise<UnlockGrant> {
    const meta = await this.records.meta();
    if (!meta || meta.devices.length === 0) throw notSetUp();
    const credential = await this.assert(
      meta,
      meta.devices.map((device) => device.id),
    );
    const device = meta.devices.find((item) => item.id === toBase64Url(credential.rawId));
    if (!device) throw failed();
    const output = prfResult(credential);
    if (!output) throw noPrf();
    const secret = await unseal(await secretKey(output, DEVICE_INFO), device.sealed).catch(() => {
      throw failed();
    });
    return this.grant(secret);
  }

  // --- Entries ---
  async remember(entry: HistoryEntry, keyFile: string): Promise<void> {
    const meta = await this.ensureMeta();
    const payload: Payload = { entry: { ...entry, key_url: '' }, keyFile };
    const { wrappedKey, sealed } = await sealForKey(
      meta.publicKey,
      textBytes(JSON.stringify(payload)),
    );
    await this.records.saveEntry({
      id: entry.entry_id,
      createdAt: entry.created_at,
      wrappedKey,
      sealed,
    });
  }

  async list(token: string | null): Promise<HistoryEntry[]> {
    const payloads = await this.payloads(token);
    return payloads.map((payload) => payload.entry);
  }

  async keyFile(token: string | null, entryId: string): Promise<string> {
    const session = this.require(token);
    const record = await this.records.entry(entryId);
    if (!record) throw new ApiError('not_found', 'This saved key was not found.', 404, null);
    return (await this.read(session, record.wrappedKey, record.sealed)).keyFile;
  }

  async remove(token: string | null, entryId: string): Promise<void> {
    this.require(token);
    await this.records.deleteEntry(entryId);
  }

  // Newest keys first, up to the size the server accepts for one key file.
  async mergedKeys(token: string | null): Promise<string> {
    const keys = new Map<string, SavedKey>();
    let size = 0;
    for (const payload of await this.payloads(token)) {
      const saved = (JSON.parse(payload.keyFile) as { keys?: SavedKey[] }).keys ?? [];
      for (const key of saved) {
        if (keys.has(key.key_id)) continue;
        size += JSON.stringify(key).length + 2;
        if (size > MAX_MERGED_KEY_BYTES) break;
        keys.set(key.key_id, key);
      }
      if (size > MAX_MERGED_KEY_BYTES) break;
    }
    if (keys.size === 0) {
      throw new ApiError('no_saved_keys', 'No keys are saved in this browser yet.', 404, null);
    }
    return JSON.stringify({ format: KEY_FILE_FORMAT, version: 1, keys: [...keys.values()] });
  }

  // --- Sessions ---
  private active(token: string | null): OpenVault | null {
    const session = this.open;
    if (!session || !token || session.token !== token) return null;
    if (this.now() >= session.expiresAt) {
      this.open = null;
      return null;
    }
    return session;
  }

  private require(token: string | null): OpenVault {
    const session = this.active(token);
    if (!session) throw locked();
    return session;
  }

  private async grant(secret: ArrayBuffer): Promise<UnlockGrant> {
    const privateKey = await importPrivateKey(secret);
    const session = {
      token: randomText(32),
      expiresAt: this.now() + UNLOCK_MS,
      secret,
      privateKey,
    };
    this.open = session;
    return { token: session.token, expires_at: new Date(session.expiresAt).toISOString() };
  }

  // A new lock needs an unlocked history, unless no lock exists yet.
  private async setupSecret(
    token: string | null,
  ): Promise<{ meta: VaultMeta; secret: ArrayBuffer }> {
    const meta = await this.ensureMeta();
    if (meta.pending) {
      const secret = await unseal(
        await rawKey(fromBase64Url(meta.pending.key)),
        meta.pending.sealed,
      );
      return { meta, secret };
    }
    return { meta, secret: this.require(token).secret };
  }

  // Until a lock is set, the private key waits under a key stored beside it.
  private async ensureMeta(): Promise<VaultMeta> {
    const existing = await this.records.meta();
    if (existing) return existing;
    this.creating ??= this.createMeta().finally(() => {
      this.creating = null;
    });
    return this.creating;
  }

  private async createMeta(): Promise<VaultMeta> {
    const { publicKey, privateKey } = await newKeyPair();
    const pendingKey = randomBytes(32);
    const meta: VaultMeta = {
      version: 1,
      publicKey,
      prfSalt: randomText(32),
      pending: {
        key: toBase64Url(pendingKey.buffer),
        sealed: await seal(await rawKey(pendingKey), privateKey),
      },
      password: null,
      devices: [],
    };
    await this.records.saveMeta(meta);
    void navigator.storage?.persist?.().catch(() => false);
    return meta;
  }

  private async payloads(token: string | null): Promise<Payload[]> {
    const session = this.require(token);
    const records = await this.records.entries();
    const payloads = await Promise.all(
      records.map((record) => this.read(session, record.wrappedKey, record.sealed)),
    );
    return payloads.sort((a, b) => b.entry.created_at.localeCompare(a.entry.created_at));
  }

  private async read(session: OpenVault, wrappedKey: string, sealed: Sealed): Promise<Payload> {
    const plain = await unsealWithKey(session.privateKey, wrappedKey, sealed);
    return JSON.parse(bytesText(plain)) as Payload;
  }

  private descriptor(id: string): PublicKeyCredentialDescriptor {
    return { type: 'public-key', id: fromBase64Url(id) };
  }

  private assert(meta: VaultMeta, ids: string[]): Promise<PublicKeyCredential> {
    return this.ceremonies.get({
      challenge: randomBytes(32),
      rpId: this.host(),
      allowCredentials: ids.map((id) => this.descriptor(id)),
      userVerification: 'required',
      timeout: CEREMONY_MS,
      extensions: { prf: { eval: { first: fromBase64Url(meta.prfSalt) } } },
    });
  }
}
