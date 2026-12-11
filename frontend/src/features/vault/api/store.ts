import { isHosted } from '@/lib/hosting';
import type { UnlockGrant, VaultStatus } from '@/types/api';

import { BrowserVault } from '../model/browserVault';
import { currentLock } from '../model/device';
import { indexedDbRecords } from '../model/records';
import { createCredential, credentialJson, getCredential } from '../model/webauthn';
import {
  addPasskey,
  getVaultStatus,
  lockVault,
  passkeyOptions,
  setPassword,
  unlockOptions,
  unlockWithDevice,
  unlockWithPassword,
} from './vault';

export interface VaultStore {
  status: (token: string | null) => Promise<VaultStatus>;
  addDevice: (token: string | null, platformOnly: boolean) => Promise<UnlockGrant>;
  unlockWithDevice: () => Promise<UnlockGrant>;
  setPassword: (token: string | null, password: string) => Promise<UnlockGrant>;
  unlockWithPassword: (password: string) => Promise<UnlockGrant>;
  lock: (token: string) => Promise<void>;
}

function deviceLabel(platformOnly: boolean): string {
  return platformOnly ? currentLock().name : 'Security key or phone';
}

export const serverVault: VaultStore = {
  status: getVaultStatus,
  addDevice: async (token, platformOnly) => {
    const ceremony = await passkeyOptions(token, platformOnly);
    const credential = await createCredential(ceremony.options);
    return addPasskey(token, ceremony, credentialJson(credential), deviceLabel(platformOnly));
  },
  unlockWithDevice: async () => {
    const ceremony = await unlockOptions();
    const credential = await getCredential(ceremony.options);
    return unlockWithDevice(ceremony, credentialJson(credential));
  },
  setPassword,
  unlockWithPassword,
  lock: lockVault,
};

let browser: BrowserVault | null = null;

export function browserVault(): BrowserVault {
  browser ??= new BrowserVault(indexedDbRecords());
  return browser;
}

export function installBrowserVault(vault: BrowserVault | null): void {
  browser = vault;
}

function browserStore(): VaultStore {
  const vault = browserVault();
  return {
    status: (token) => vault.status(token),
    addDevice: (token, platformOnly) =>
      vault.addDevice(token, platformOnly, deviceLabel(platformOnly)),
    unlockWithDevice: () => vault.unlockWithDevice(),
    setPassword: (token, password) => vault.setPassword(token, password),
    unlockWithPassword: (password) => vault.unlockWithPassword(password),
    lock: (token) => vault.lock(token),
  };
}

export function vaultStore(): VaultStore {
  return isHosted() ? browserStore() : serverVault;
}
