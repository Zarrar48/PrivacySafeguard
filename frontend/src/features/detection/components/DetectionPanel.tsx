import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { useWorkflow } from '@/features/workflow';
import type { EntityType } from '@/types/api';

import { useAnalyze } from '../hooks/useAnalyze';
import { EntityTable } from './EntityTable';

export function DetectionPanel() {
  const file = useWorkflow((state) => state.file);
  const analysis = useWorkflow((state) => state.analysis);
  const overrides = useWorkflow((state) => state.overrides);
  const setOverride = useWorkflow((state) => state.setOverride);
  const { mutate, isPending, error } = useAnalyze(true);

  if (!file) return null;
  if (error) {
    return (
      <ErrorState
        title="The file could not be analyzed"
        message={error.message}
        requestId={error.requestId}
        onRetry={() => {
          mutate();
        }}
      />
    );
  }
  if (!analysis) {
    return (
      <div role="status" aria-label="Detecting sensitive data" className="flex flex-col gap-3">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  return (
    <EntityTable
      columns={file.preview.columns}
      entities={analysis.entities}
      overrides={overrides}
      disabled={isPending}
      onOverride={(column: string, entity: EntityType | null | undefined) => {
        setOverride(column, entity);
        mutate();
      }}
    />
  );
}
