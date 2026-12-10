import type { ReactNode } from 'react';

import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';

import { useVaultStatus, useVaultToken } from '../hooks/useVault';
import { UnlockCard } from './UnlockCard';
import { VaultBar } from './VaultBar';

export interface UnlockGateProps {
  children: ReactNode;
  title?: string;
  compact?: boolean;
}

export function UnlockGate({ children, title, compact = false }: UnlockGateProps) {
  const status = useVaultStatus();
  const token = useVaultToken();

  if (status.isPending) return <Skeleton className="h-40 w-full" />;
  if (status.isError) {
    return (
      <ErrorState
        title="The key history could not be checked"
        message={status.error.message}
        requestId={status.error.requestId}
        onRetry={() => {
          void status.refetch();
        }}
      />
    );
  }
  if (!token || !status.data.unlocked) {
    return <UnlockCard status={status.data} title={title} compact={compact} />;
  }
  return (
    <div className="flex flex-col gap-4">
      <VaultBar status={status.data} />
      {children}
    </div>
  );
}
