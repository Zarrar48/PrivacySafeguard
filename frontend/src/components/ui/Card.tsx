import type { HTMLAttributes } from 'react';

import { cn } from '@/lib/cn';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  raised?: boolean;
  tone?: 'surface' | 'sunken';
}

export function Card({ raised = false, tone = 'surface', className, ...rest }: CardProps) {
  return (
    <div
      className={cn(
        'rule rounded-lg border-ink',
        tone === 'surface' ? 'bg-surface' : 'bg-sunken',
        raised && 'shadow-raised',
        className,
      )}
      {...rest}
    />
  );
}
