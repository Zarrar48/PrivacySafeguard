import { Check, ChevronDown } from 'lucide-react';
import { Select } from 'radix-ui';

import { cn } from '@/lib/cn';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectFieldProps {
  label: string;
  value: string;
  options: SelectOption[];
  onValueChange: (value: string) => void;
  hideLabel?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

export function SelectField({
  label,
  value,
  options,
  onValueChange,
  hideLabel = false,
  disabled,
  placeholder,
  className,
}: SelectFieldProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <span className={cn('text-sm font-semibold', hideLabel && 'sr-only')}>{label}</span>
      <Select.Root value={value} onValueChange={onValueChange} disabled={disabled}>
        <Select.Trigger
          aria-label={label}
          className="rule inline-flex min-h-11 w-full items-center justify-between gap-2 rounded-md border-ink bg-surface px-3 text-left text-fg disabled:cursor-not-allowed disabled:opacity-55"
        >
          <Select.Value placeholder={placeholder} />
          <Select.Icon>
            <ChevronDown aria-hidden className="size-4" strokeWidth={1.75} />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Content
            position="popper"
            sideOffset={6}
            className="rule z-50 max-h-72 min-w-(--radix-select-trigger-width) overflow-hidden rounded-md border-ink bg-surface text-fg shadow-raised"
          >
            <Select.Viewport className="p-1">
              {options.map((option) => (
                <Select.Item
                  key={option.value}
                  value={option.value}
                  className="flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-sm px-3 text-sm outline-none data-[highlighted]:bg-brand data-[highlighted]:text-on-brand"
                >
                  <Select.ItemText>{option.label}</Select.ItemText>
                  <Select.ItemIndicator>
                    <Check aria-hidden className="size-4" strokeWidth={1.75} />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.Viewport>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
    </div>
  );
}
