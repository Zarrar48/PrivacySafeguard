import { RadioGroup } from 'radix-ui';
import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  label: string;
  value: T;
  options: SegmentOption<T>[];
  onValueChange: (value: T) => void;
  className?: string;
  iconOnly?: boolean;
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onValueChange,
  className,
  iconOnly = false,
}: SegmentedControlProps<T>) {
  return (
    <RadioGroup.Root
      aria-label={label}
      value={value}
      orientation="horizontal"
      onValueChange={(next) => {
        onValueChange(next as T);
      }}
      className={cn(
        'rule inline-flex flex-wrap gap-1 rounded-md border-ink bg-surface p-1',
        !iconOnly && 'max-sm:flex max-sm:w-full',
        className,
      )}
    >
      {options.map((option) => (
        <RadioGroup.Item
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          className={cn(
            'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-sm px-3 text-sm font-semibold text-fg transition-colors duration-[120ms] hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-brand data-[state=checked]:text-on-brand',
            iconOnly ? 'min-w-11 px-0' : 'max-sm:grow',
          )}
        >
          {option.icon}
          <span className={cn(iconOnly && 'sr-only')}>{option.label}</span>
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}
