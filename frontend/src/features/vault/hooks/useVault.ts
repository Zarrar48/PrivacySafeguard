import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { isApiError, type ApiError } from '@/lib/apiClient';
import { toast } from '@/lib/toast';
import type { UnlockGrant, VaultStatus } from '@/types/api';

import { vaultStore } from '../api/store';
import { ceremonyError, deviceSupport, type DeviceSupport } from '../model/device';
import { activeToken, useVaultSession } from '../model/session';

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
      const status = await vaultStore().status(token);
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
        return await vaultStore().addDevice(token, platformOnly);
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
        return await vaultStore().unlockWithDevice();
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
    mutationFn: (password) => vaultStore().setPassword(token, password),
    onSuccess: (result) => {
      granted(result);
      toast.success('Password saved.');
    },
  });
}

export function usePasswordUnlock() {
  const granted = useGranted();
  return useMutation<UnlockGrant, ApiError, string>({
    mutationFn: (password) => vaultStore().unlockWithPassword(password),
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
  if (token)
    vaultStore()
      .lock(token)
      .catch(() => undefined);
}

export function useLock() {
  const token = useVaultToken();
  const client = useQueryClient();
  return useMutation<void, ApiError, void>({
    mutationFn: () => (token ? vaultStore().lock(token) : Promise.resolve()),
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
