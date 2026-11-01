import type { ReactNode } from 'react';

import { RedactionBar } from '@/components/brand/RedactionBar';
import { cn } from '@/lib/cn';

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-start gap-4 py-8', className)}>
      <div aria-hidden className="flex flex-col gap-2">
        <RedactionBar width="9rem" />
        <RedactionBar width="6rem" className="bg-line" />
        <RedactionBar width="7.5rem" />
      </div>
      <div className="flex max-w-prose flex-col gap-1">
        <h3 className="text-lg">{title}</h3>
        {description && <p className="text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}
