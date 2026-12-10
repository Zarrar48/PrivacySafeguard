export { bearer } from './api/vault';
export { LockPrompt } from './components/LockPrompt';
export { UnlockGate } from './components/UnlockGate';
export { VaultGuard } from './components/VaultGuard';
export {
  clearVaultSession,
  forgetSessionOn,
  LOCKED_ON_LEAVE,
  lockSession,
  useLockOnLeave,
  useVaultToken,
  VAULT_KEY,
} from './hooks/useVault';
export { currentLock } from './model/device';
