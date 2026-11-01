import type { HTMLAttributes, ReactNode } from 'react';

import { cn } from '@/lib/cn';

export type ChipTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger';

export interface ChipProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: ChipTone;
  icon?: ReactNode;
}

const TONES: Record<ChipTone, string> = {
  neutral: 'text-muted',
  brand: 'text-brand',
  success: 'text-ok',
  warning: 'text-caution',
  danger: 'text-bad',
};

export function Chip({ tone = 'neutral', icon, className, children, ...rest }: ChipProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-current bg-surface px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        TONES[tone],
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </span>
  );
}
