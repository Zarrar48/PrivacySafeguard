import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { UnlockGate } from '@/features/vault';

import { useDeleteEntry, useHistory, useSavedKeyDownload } from '../hooks/useHistory';
import { HistoryList } from './HistoryList';

function UnlockedHistory() {
  const history = useHistory();
  const download = useSavedKeyDownload();
  const remove = useDeleteEntry();

  if (history.isPending) return <Skeleton className="h-48 w-full" />;
  if (history.isError) {
    return (
      <ErrorState
        title="The key history could not be loaded"
        message={history.error.message}
        requestId={history.error.requestId}
        onRetry={() => {
          void history.refetch();
        }}
      />
    );
  }
  return (
    <HistoryList
      entries={history.data}
      downloading={download.isPending ? (download.variables.entry_id ?? null) : null}
      deleting={remove.isPending}
      onDownload={(entry) => {
        download.mutate(entry);
      }}
      onDelete={(entry, done) => {
        remove.mutate(entry.entry_id, { onSettled: done });
      }}
    />
  );
}

export function HistoryPanel() {
  return (
    <UnlockGate>
      <UnlockedHistory />
    </UnlockGate>
  );
}
