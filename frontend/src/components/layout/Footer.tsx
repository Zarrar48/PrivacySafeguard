import { ShieldCheck } from 'lucide-react';

import { isHosted } from '@/lib/hosting';
export function Footer() {
  return (
    <footer className="rule border-x-0 border-b-0 border-line">
      <div className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-5 text-sm text-muted sm:px-6 lg:px-8">
        <span className="inline-flex items-center gap-2">
          <ShieldCheck aria-hidden className="size-4 text-brand" strokeWidth={1.75} />
          {isHosted()
            ? 'Files are deleted from the server automatically.'
            : 'Nothing leaves your machine.'}
        </span>
        <span>PrivacyGuard {__APP_VERSION__}</span>
        <span>MIT licence</span>
      </div>
    </footer>
  );
}
