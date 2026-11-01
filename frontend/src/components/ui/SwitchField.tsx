import { Switch } from 'radix-ui';
import { useId } from 'react';

import { cn } from '@/lib/cn';

export interface SwitchFieldProps {
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

export function SwitchField({
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
  className,
}: SwitchFieldProps) {
  const id = useId();
  return (
    <div className={cn('flex items-start gap-3', className)}>
      <Switch.Root
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-describedby={description ? `${id}-description` : undefined}
        className="rule relative mt-0.5 h-7 w-12 shrink-0 after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']  rounded-full border-ink bg-sunken transition-colors duration-[120ms] data-[state=checked]:bg-brand disabled:cursor-not-allowed disabled:opacity-55"
      >
        <Switch.Thumb className="rule block size-5 translate-x-0.5 rounded-full border-ink bg-surface transition-transform duration-[120ms] data-[state=checked]:translate-x-[22px]" />
      </Switch.Root>
      <div className="flex flex-col">
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        {description && (
          <p id={`${id}-description`} className="text-sm text-muted">
            {description}
          </p>
        )}
      </div>
    </div>
  );
}
