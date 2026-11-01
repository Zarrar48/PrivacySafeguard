import { Progress } from 'radix-ui';

import { cn } from '@/lib/cn';

export interface ProgressBarProps {
  label: string;
  value?: number | null;
  className?: string;
}

export function ProgressBar({ label, value = null, className }: ProgressBarProps) {
  const determinate = value !== null;
  return (
    <Progress.Root
      aria-label={label}
      value={value}
      className={cn(
        'rule relative h-3 w-full overflow-hidden rounded-full border-ink bg-sunken',
        className,
      )}
    >
      {determinate ? (
        <Progress.Indicator
          className="h-full bg-brand transition-[width] duration-200 ease-out"
          style={{ width: `${String(value)}%` }}
        />
      ) : (
        <Progress.Indicator className="h-full w-1/3 animate-[slide-block_1.1s_var(--ease-out)_infinite] bg-brand" />
      )}
    </Progress.Root>
  );
}
