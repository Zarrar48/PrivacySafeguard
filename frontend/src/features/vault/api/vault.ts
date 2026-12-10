import { api } from '@/lib/apiClient';
import type { Ceremony, UnlockGrant, VaultStatus } from '@/types/api';

export function bearer(token: string | null): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function getVaultStatus(token: string | null): Promise<VaultStatus> {
  const response = await api.get<VaultStatus>('/api/v1/vault', { headers: bearer(token) });
  return response.data;
}

export async function passkeyOptions(
  token: string | null,
  platformOnly: boolean,
): Promise<Ceremony> {
  const response = await api.post<Ceremony>(
    '/api/v1/vault/passkeys/options',
    { platform_only: platformOnly },
    { headers: bearer(token) },
  );
  return response.data;
}

export async function addPasskey(
  token: string | null,
  ceremony: Ceremony,
  credential: Record<string, unknown>,
  label: string,
): Promise<UnlockGrant> {
  const response = await api.post<UnlockGrant>(
    '/api/v1/vault/passkeys',
    { challenge_id: ceremony.challenge_id, credential, label },
    { headers: bearer(token) },
  );
  return response.data;
}

export async function unlockOptions(): Promise<Ceremony> {
  const response = await api.post<Ceremony>('/api/v1/vault/unlock/options');
  return response.data;
}

export async function unlockWithDevice(
  ceremony: Ceremony,
  credential: Record<string, unknown>,
): Promise<UnlockGrant> {
  const response = await api.post<UnlockGrant>('/api/v1/vault/unlock', {
    challenge_id: ceremony.challenge_id,
    credential,
  });
  return response.data;
}

export async function setPassword(token: string | null, password: string): Promise<UnlockGrant> {
  const response = await api.post<UnlockGrant>(
    '/api/v1/vault/password',
    { password },
    { headers: bearer(token) },
  );
  return response.data;
}

export async function unlockWithPassword(password: string): Promise<UnlockGrant> {
  const response = await api.post<UnlockGrant>('/api/v1/vault/unlock/password', { password });
  return response.data;
}

export async function lockVault(token: string): Promise<void> {
  await api.post('/api/v1/vault/lock', null, { headers: bearer(token) });
}
