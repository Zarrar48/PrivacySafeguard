import type { ReactNode } from 'react';

import { Footer } from '@/components/layout/Footer';
import { Header } from '@/components/layout/Header';

export interface AppShellProps {
  status?: ReactNode;
  actions?: ReactNode;
  banner?: ReactNode;
  children: ReactNode;
}

export function AppShell({ status, actions, banner, children }: AppShellProps) {
  return (
    <div className="flex min-h-dvh flex-col max-sm:pb-[calc(4.5rem+env(safe-area-inset-bottom))]">
      <a
        href="#main"
        className="sr-only rounded-md bg-brand px-4 py-3 font-semibold text-on-brand focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
      >
        Skip to content
      </a>
      <Header status={status} actions={actions} />
      {banner}
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 outline-none sm:px-6 lg:px-8"
      >
        {children}
      </main>
      <Footer />
    </div>
  );
}
