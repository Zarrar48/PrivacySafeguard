import type { Sealed } from './sealing';

export interface PasswordLock {
  salt: string;
  iterations: number;
  sealed: Sealed;
}

export interface DeviceLock {
  id: string;
  label: string;
  sealed: Sealed;
}

export interface VaultMeta {
  version: 1;
  publicKey: JsonWebKey;
  prfSalt: string;
  pending: { key: string; sealed: Sealed } | null;
  password: PasswordLock | null;
  devices: DeviceLock[];
}

export interface SealedEntry {
  id: string;
  createdAt: string;
  wrappedKey: string;
  sealed: Sealed;
}

export interface VaultRecords {
  meta: () => Promise<VaultMeta | null>;
  saveMeta: (meta: VaultMeta) => Promise<void>;
  entries: () => Promise<SealedEntry[]>;
  entry: (id: string) => Promise<SealedEntry | null>;
  saveEntry: (entry: SealedEntry) => Promise<void>;
  deleteEntry: (id: string) => Promise<void>;
}

// --- Memory ---
export function memoryRecords(): VaultRecords {
  let meta: VaultMeta | null = null;
  const entries = new Map<string, SealedEntry>();
  return {
    meta: () => Promise.resolve(meta && structuredClone(meta)),
    saveMeta: (next) => {
      meta = structuredClone(next);
      return Promise.resolve();
    },
    entries: () => Promise.resolve([...entries.values()].map((item) => structuredClone(item))),
    entry: (id) => Promise.resolve(structuredClone(entries.get(id) ?? null)),
    saveEntry: (entry) => {
      entries.set(entry.id, structuredClone(entry));
      return Promise.resolve();
    },
    deleteEntry: (id) => {
      entries.delete(id);
      return Promise.resolve();
    },
  };
}

// --- IndexedDB ---
const DATABASE = 'privacyguard-vault';
const META = 'meta';
const ENTRIES = 'entries';
const META_ID = 'vault';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(META);
      request.result.createObjectStore(ENTRIES, { keyPath: 'id' });
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error('The browser storage could not be opened.'));
    };
  });
}

export function indexedDbRecords(): VaultRecords {
  let database: Promise<IDBDatabase> | null = null;

  // Resolves once the transaction commits, with the request's result.
  const run = async <T>(
    name: string,
    mode: IDBTransactionMode,
    act: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> => {
    database ??= openDatabase();
    const transaction = (await database).transaction(name, mode);
    const request = act(transaction.objectStore(name));
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => {
        resolve(request.result);
      };
      transaction.onerror = () => {
        reject(transaction.error ?? new Error('The browser storage failed.'));
      };
      transaction.onabort = () => {
        reject(transaction.error ?? new Error('The browser storage failed.'));
      };
    });
  };

  return {
    meta: async () =>
      ((await run(META, 'readonly', (store) => store.get(META_ID))) as VaultMeta | undefined) ??
      null,
    saveMeta: async (meta) => {
      await run(META, 'readwrite', (store) => store.put(meta, META_ID));
    },
    entries: async () =>
      (await run(ENTRIES, 'readonly', (store) => store.getAll())) as SealedEntry[],
    entry: async (id) =>
      ((await run(ENTRIES, 'readonly', (store) => store.get(id))) as SealedEntry | undefined) ??
      null,
    saveEntry: async (entry) => {
      await run(ENTRIES, 'readwrite', (store) => store.put(entry));
    },
    deleteEntry: async (id) => {
      await run(ENTRIES, 'readwrite', (store) => store.delete(id));
    },
  };
}
