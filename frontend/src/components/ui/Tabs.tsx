import { Tabs as RadixTabs } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/cn';

export const Tabs = RadixTabs.Root;

export function TabsList({ className, ...rest }: ComponentProps<typeof RadixTabs.List>) {
  return (
    <RadixTabs.List
      className={cn(
        'rule inline-flex gap-1 rounded-md border-ink bg-sunken p-1 max-sm:flex max-sm:w-full',
        className,
      )}
      {...rest}
    />
  );
}

export function TabsTrigger({ className, ...rest }: ComponentProps<typeof RadixTabs.Trigger>) {
  return (
    <RadixTabs.Trigger
      className={cn(
        'min-h-11 rounded-sm px-4 text-sm font-semibold max-sm:flex-1 max-sm:px-2 text-fg transition-colors duration-[120ms] hover:bg-surface data-[state=active]:bg-brand data-[state=active]:text-on-brand',
        className,
      )}
      {...rest}
    />
  );
}

export function TabsContent({ className, ...rest }: ComponentProps<typeof RadixTabs.Content>) {
  return <RadixTabs.Content className={cn('pt-4', className)} {...rest} />;
}
