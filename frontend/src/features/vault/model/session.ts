import { create } from 'zustand';

import type { UnlockGrant } from '@/types/api';

export interface VaultSession {
  token: string | null;
  expiresAt: string | null;
  grant: (grant: UnlockGrant) => void;
  clear: () => void;
}

// Memory only: a reload or a closed tab locks the history again.
export const useVaultSession = create<VaultSession>()((set) => ({
  token: null,
  expiresAt: null,
  grant: (grant) => {
    set({ token: grant.token, expiresAt: grant.expires_at });
  },
  clear: () => {
    set({ token: null, expiresAt: null });
  },
}));

export function activeToken(
  session: Pick<VaultSession, 'token' | 'expiresAt'>,
  now = Date.now(),
): string | null {
  if (!session.token || !session.expiresAt) return null;
  return Date.parse(session.expiresAt) > now ? session.token : null;
}
