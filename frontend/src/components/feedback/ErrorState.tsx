import { RefreshCw, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';

export interface ErrorStateProps {
  title: string;
  message: string;
  requestId?: string | null;
  onRetry?: () => void;
  action?: ReactNode;
  className?: string;
}

export function ErrorState({
  title,
  message,
  requestId,
  onRetry,
  action,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'rule flex flex-col items-start gap-3 rounded-lg border-bad bg-surface p-5',
        className,
      )}
    >
      <div className="flex items-center gap-2 text-bad">
        <TriangleAlert aria-hidden className="size-5" strokeWidth={1.75} />
        <h3 className="text-lg">{title}</h3>
      </div>
      <p className="max-w-prose">{message}</p>
      {requestId && (
        <p className="font-mono text-xs text-muted">
          Request ID: <span>{requestId}</span>
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {onRetry && (
          <Button
            variant="secondary"
            icon={<RefreshCw aria-hidden className="size-4" strokeWidth={1.75} />}
            onClick={onRetry}
          >
            Try again
          </Button>
        )}
        {action}
      </div>
    </div>
  );
}
