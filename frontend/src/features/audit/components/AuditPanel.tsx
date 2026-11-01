import { useQuery } from '@tanstack/react-query';

import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import type { ApiError } from '@/lib/apiClient';
import type { AuditReportData } from '@/types/api';

import { fetchAudit } from '../api/audit';
import { AuditReport } from './AuditReport';

export function AuditPanel({ jobId, url }: { jobId: string; url: string }) {
  const { data, error, isPending, refetch } = useQuery<AuditReportData, ApiError>({
    queryKey: ['audit', jobId],
    queryFn: () => fetchAudit(url),
    retry: false,
  });
  if (isPending) return <Skeleton className="h-48 w-full" />;
  if (error) {
    return (
      <ErrorState
        title="The audit report could not be loaded"
        message={error.message}
        requestId={error.requestId}
        onRetry={() => {
          void refetch();
        }}
      />
    );
  }
  return <AuditReport report={data} />;
}
