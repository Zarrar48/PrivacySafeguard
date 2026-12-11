import { Copy, Download, Eye, EyeOff, History, KeyRound } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { Skeleton } from '@/components/feedback/Skeleton';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { useCopy } from '@/hooks/useCopy';
import { METHOD_LABEL } from '@/lib/labels';
import { isHosted } from '@/lib/hosting';
import { toast } from '@/lib/toast';
import type { KeyInfo } from '@/types/api';

import { saveKey } from '../hooks/useJobs';

export interface KeyVaultProps {
  keyText: string | undefined;
  loading: boolean;
  errorMessage?: string;
  keys: KeyInfo[];
  saved: boolean;
  lockName: string;
  filename: string;
}

export function KeyVault({
  keyText,
  loading,
  errorMessage,
  keys,
  saved,
  lockName,
  filename,
}: KeyVaultProps) {
  const [revealed, setRevealed] = useState(false);
  const { copied, copy } = useCopy();

  return (
    <Card raised className="flex flex-col gap-4 p-6">
      <div className="flex flex-col gap-3">
        <h3 className="flex items-center gap-2 text-lg">
          <KeyRound aria-hidden className="size-5" strokeWidth={1.75} />
          {keys.length > 1 ? `Decryption keys (${String(keys.length)})` : 'Decryption key'}
        </h3>
        <ul aria-label="Keys in this file" className="flex flex-wrap gap-2">
          {keys.map((key) => (
            <li key={key.key_id}>
              <Chip>
                {METHOD_LABEL[key.algorithm]} <span className="font-mono">{key.key_id}</span>
              </Chip>
            </li>
          ))}
        </ul>
      </div>

      {loading ? (
        <Skeleton className="h-12 w-full" />
      ) : errorMessage ? (
        <p role="alert" className="font-medium text-bad">
          {errorMessage}
        </p>
      ) : (
        <pre
          aria-label="Decryption key"
          className="rule max-h-72 overflow-auto rounded-md border-ink bg-sunken px-4 py-3 font-mono text-sm break-all whitespace-pre-wrap"
        >
          {revealed ? keyText : '•'.repeat(44)}
        </pre>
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
          className="max-w-full"
        >
          <span className="min-w-0 truncate leading-normal">Download {filename}</span>
        </Button>
      </div>
      {saved && (
        <p className="flex max-w-prose items-start gap-2 text-sm">
          <History aria-hidden className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
          <span>
            Saved to your{' '}
            <Link to="/history" className="font-semibold underline">
              key history
            </Link>
            {isHosted()
              ? ' in this browser. Unlock it on this device to get the key again.'
              : `. It never expires; unlock with ${lockName} to get it again.`}
          </span>
        </p>
      )}
      <p className="max-w-prose text-sm text-muted">
        Send the key file through a different channel than the protected file, for example the file
        by email and the key by message. Anyone who has both can read the encrypted columns.
      </p>
    </Card>
  );
}
