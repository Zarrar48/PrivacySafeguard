import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { isApiError, type ApiError } from '@/lib/apiClient';
import { toast } from '@/lib/toast';
import type { UnlockGrant, VaultStatus } from '@/types/api';

import {
  addPasskey,
  getVaultStatus,
  lockVault,
  passkeyOptions,
  setPassword,
  unlockOptions,
  unlockWithDevice,
  unlockWithPassword,
} from '../api/vault';
import { ceremonyError, currentLock, deviceSupport, type DeviceSupport } from '../model/device';
import { activeToken, useVaultSession } from '../model/session';
import { createCredential, credentialJson, getCredential } from '../model/webauthn';

export const VAULT_KEY = ['vault'];
export const LOCKED_ON_LEAVE: readonly string[] = ['/history', '/decrypt'];

export function useVaultToken(): string | null {
  return useVaultSession((state) => activeToken(state));
}

export function clearVaultSession(): void {
  useVaultSession.getState().clear();
}

export function forgetSessionOn(error: unknown): void {
  if (isApiError(error, 'vault_locked')) useVaultSession.getState().clear();
}

export function useVaultStatus() {
  const token = useVaultToken();
  return useQuery<VaultStatus, ApiError>({
    queryKey: [...VAULT_KEY, token],
    queryFn: async () => {
      const status = await getVaultStatus(token);
      if (token && !status.unlocked) useVaultSession.getState().clear();
      return status;
    },
  });
}

export function useDeviceSupport() {
  return useQuery<DeviceSupport>({
    queryKey: ['device-support'],
    queryFn: deviceSupport,
    staleTime: Infinity,
  });
}

function useGranted() {
  const grant = useVaultSession((state) => state.grant);
  const client = useQueryClient();
  return (result: UnlockGrant) => {
    grant(result);
    void client.invalidateQueries({ queryKey: VAULT_KEY });
  };
}

export function useAddDevice() {
  const token = useVaultToken();
  const granted = useGranted();
  return useMutation<UnlockGrant, ApiError, { platformOnly: boolean }>({
    mutationFn: async ({ platformOnly }) => {
      try {
        const ceremony = await passkeyOptions(token, platformOnly);
        const credential = await createCredential(ceremony.options);
        const label = platformOnly ? currentLock().name : 'Security key or phone';
        return await addPasskey(token, ceremony, credentialJson(credential), label);
      } catch (error) {
        throw ceremonyError(error);
      }
    },
    onSuccess: (result) => {
      granted(result);
      toast.success('Device lock is set up.');
    },
  });
}

export function useDeviceUnlock() {
  const granted = useGranted();
  return useMutation<UnlockGrant, ApiError, void>({
    mutationFn: async () => {
      try {
        const ceremony = await unlockOptions();
        const credential = await getCredential(ceremony.options);
        return await unlockWithDevice(ceremony, credentialJson(credential));
      } catch (error) {
        throw ceremonyError(error);
      }
    },
    onSuccess: granted,
  });
}

export function useSetPassword() {
  const token = useVaultToken();
  const granted = useGranted();
  return useMutation<UnlockGrant, ApiError, string>({
    mutationFn: (password) => setPassword(token, password),
    onSuccess: (result) => {
      granted(result);
      toast.success('Password saved.');
    },
  });
}

export function usePasswordUnlock() {
  const granted = useGranted();
  return useMutation<UnlockGrant, ApiError, string>({
    mutationFn: unlockWithPassword,
    onSuccess: granted,
  });
}

function forgetUnlock(client: QueryClient): void {
  useVaultSession.getState().clear();
  client.removeQueries({ queryKey: ['history'] });
  void client.invalidateQueries({ queryKey: VAULT_KEY });
}

// Ends the unlock on the server too; a failed call still forgets it here.
export function lockSession(client: QueryClient): void {
  const token = activeToken(useVaultSession.getState());
  forgetUnlock(client);
  if (token) lockVault(token).catch(() => undefined);
}

export function useLock() {
  const token = useVaultToken();
  const client = useQueryClient();
  return useMutation<void, ApiError, void>({
    mutationFn: () => (token ? lockVault(token) : Promise.resolve()),
    onSettled: () => {
      forgetUnlock(client);
    },
  });
}

export function useLockOnLeave(pathname: string): void {
  const client = useQueryClient();
  const previous = useRef(pathname);
  useEffect(() => {
    const left = previous.current;
    previous.current = pathname;
    if (left !== pathname && LOCKED_ON_LEAVE.includes(left)) lockSession(client);
  }, [pathname, client]);
}
