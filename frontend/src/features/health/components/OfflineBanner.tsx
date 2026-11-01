import { RefreshCw, WifiOff } from 'lucide-react';

import { Button } from '@/components/ui/Button';

import { useHealth } from '../hooks/useHealth';

export function OfflineBanner() {
  const { isError, isFetching, refetch } = useHealth();
  if (!isError) return null;
  return (
    <div
      role="alert"
      className="rule border-x-0 border-t-0 border-ink bg-caution-fill text-on-caution"
    >
      <div className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
        <WifiOff aria-hidden className="size-5 shrink-0" strokeWidth={1.75} />
        <p className="flex-1 basis-80 text-sm font-medium">
          The backend is not running, so nothing can be uploaded or decrypted. Start it with{' '}
          <code className="font-mono">npm run dev</code>, then retry.
        </p>
        <Button
          size="sm"
          variant="secondary"
          loading={isFetching}
          icon={<RefreshCw aria-hidden className="size-4" strokeWidth={1.75} />}
          onClick={() => {
            void refetch();
          }}
        >
          Retry
        </Button>
      </div>
    </div>
  );
}
