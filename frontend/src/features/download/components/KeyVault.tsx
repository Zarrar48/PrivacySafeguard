import { Copy, Download, Eye, EyeOff, KeyRound, Timer } from 'lucide-react';
import { useState } from 'react';

import { Skeleton } from '@/components/feedback/Skeleton';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CountdownRing } from '@/components/ui/CountdownRing';
import { useCopy } from '@/hooks/useCopy';
import { useCountdown } from '@/hooks/useCountdown';
import { formatClock } from '@/lib/format';
import { toast } from '@/lib/toast';

import { saveKey } from '../hooks/useJobs';

export interface KeyVaultProps {
  keyText: string | undefined;
  loading: boolean;
  errorMessage?: string;
  expiresAt: string;
  filename: string;
}

export function KeyVault({ keyText, loading, errorMessage, expiresAt, filename }: KeyVaultProps) {
  const [revealed, setRevealed] = useState(false);
  const { copied, copy } = useCopy();
  const countdown = useCountdown(expiresAt);
  const clock = formatClock(countdown.remainingMs);

  return (
    <Card raised className="flex flex-col gap-4 p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h3 className="flex items-center gap-2 text-lg">
            <KeyRound aria-hidden className="size-5" strokeWidth={1.75} />
            Decryption key
          </h3>
          <p className="flex items-center gap-1.5 text-sm text-muted">
            <Timer aria-hidden className="size-4" strokeWidth={1.75} />
            {countdown.expired ? 'This key has expired.' : `Expires in ${clock}`}
          </p>
        </div>
        <CountdownRing
          ratio={countdown.ratio}
          expired={countdown.expired}
          label={countdown.expired ? 'Key expired' : `Key expires in ${clock}`}
        >
          {clock}
        </CountdownRing>
      </div>

      {loading ? (
        <Skeleton className="h-12 w-full" />
      ) : errorMessage ? (
        <p role="alert" className="font-medium text-bad">
          {errorMessage}
        </p>
      ) : (
        <p
          aria-label="Decryption key"
          className="rule overflow-x-auto rounded-md border-ink bg-sunken px-4 py-3 font-mono text-base break-all"
        >
          {revealed ? keyText : '•'.repeat(44)}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          disabled={!keyText}
          icon={
            revealed ? (
              <EyeOff aria-hidden className="size-4" strokeWidth={1.75} />
            ) : (
              <Eye aria-hidden className="size-4" strokeWidth={1.75} />
            )
          }
          onClick={() => {
            setRevealed(!revealed);
          }}
        >
          {revealed ? 'Hide key' : 'Show key'}
        </Button>
        <Button
          variant="secondary"
          disabled={!keyText}
          icon={<Copy aria-hidden className="size-4" strokeWidth={1.75} />}
          onClick={() => {
            if (keyText)
              void copy(keyText).then((ok) => {
                if (ok) toast.success('Key copied');
                else toast.error('Copy failed. Select the key and copy it by hand.');
              });
          }}
        >
          {copied ? 'Copied' : 'Copy key'}
        </Button>
        <Button
          disabled={!keyText}
          icon={<Download aria-hidden className="size-4" strokeWidth={1.75} />}
          onClick={() => {
            if (keyText) saveKey(keyText, filename);
          }}
        >
          Download {filename}
        </Button>
      </div>
      <p className="max-w-prose text-sm text-muted">
        Send the key through a different channel than the file, for example the file by email and
        the key by message. Anyone who has both can read the protected data.
      </p>
    </Card>
  );
}
