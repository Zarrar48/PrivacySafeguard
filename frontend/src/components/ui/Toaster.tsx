import { CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import { Toast } from 'radix-ui';
import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';
import { dismissToast, useToasts, type ToastKind } from '@/lib/toast';

const ICONS: Record<ToastKind, ReactNode> = {
  success: <CircleCheck aria-hidden className="size-5 text-ok" strokeWidth={1.75} />,
  error: <TriangleAlert aria-hidden className="size-5 text-bad" strokeWidth={1.75} />,
  info: <Info aria-hidden className="size-5 text-brand" strokeWidth={1.75} />,
};

export function Toaster() {
  const toasts = useToasts();
  return (
    <Toast.Provider swipeDirection="right" duration={4500}>
      {toasts.map((item) => (
        <Toast.Root
          key={item.id}
          type={item.kind === 'error' ? 'foreground' : 'background'}
          onOpenChange={(open) => {
            if (!open) dismissToast(item.id);
          }}
          className={cn(
            'rule flex items-center gap-3 rounded-md border-ink bg-surface p-3 pr-2 text-fg shadow-raised',
          )}
        >
          {ICONS[item.kind]}
          <Toast.Description className="flex-1 text-sm font-medium">
            {item.message}
          </Toast.Description>
          <Toast.Close
            aria-label="Dismiss"
            className="grid size-11 place-items-center rounded-md hover:bg-sunken"
          >
            <X aria-hidden className="size-4" strokeWidth={1.75} />
          </Toast.Close>
        </Toast.Root>
      ))}
      <Toast.Viewport className="fixed right-4 bottom-4 z-[60] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3 outline-none max-sm:bottom-[calc(5rem+env(safe-area-inset-bottom))]" />
    </Toast.Provider>
  );
}
