import { CircleCheck, LoaderCircle, RefreshCw, WifiOff } from 'lucide-react';

import { Chip } from '@/components/ui/Chip';

import { useHealth } from '../hooks/useHealth';

export function BackendStatus() {
  const { isPending, isError, isFetching, refetch } = useHealth();

  if (isPending) {
    return (
      <Chip
        role="status"
        icon={<LoaderCircle aria-hidden className="size-3.5 animate-spin" strokeWidth={1.75} />}
      >
        <span className="max-lg:sr-only">Checking backend</span>
      </Chip>
    );
  }
  if (isError) {
    return (
      <span role="status" className="inline-flex items-center gap-1">
        <Chip tone="danger" icon={<WifiOff aria-hidden className="size-3.5" strokeWidth={1.75} />}>
          <span className="max-lg:sr-only">Backend offline</span>
        </Chip>
        <button
          type="button"
          aria-label="Retry connection"
          disabled={isFetching}
          onClick={() => {
            void refetch();
          }}
          className="grid size-11 place-items-center rounded-md text-bad hover:bg-sunken disabled:opacity-55"
        >
          <RefreshCw aria-hidden className="size-4" strokeWidth={1.75} />
        </button>
      </span>
    );
  }
  return (
    <Chip
      role="status"
      tone="success"
      icon={<CircleCheck aria-hidden className="size-3.5" strokeWidth={1.75} />}
    >
      <span className="max-lg:sr-only">Backend connected</span>
    </Chip>
  );
}
