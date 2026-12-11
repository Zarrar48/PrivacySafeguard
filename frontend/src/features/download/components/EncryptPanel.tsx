import { FileCheck2, FileSpreadsheet, KeyRound, Lock } from 'lucide-react';

import { ErrorState } from '@/components/feedback/ErrorState';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { useWorkflow } from '@/features/workflow';
import { pluralize } from '@/lib/format';
import { isHosted } from '@/lib/hosting';
import { CIPHER_METHODS, METHOD_LABEL } from '@/lib/labels';

import { useProcessEncrypt } from '../hooks/useJobs';

const outputs = () => [
  {
    icon: FileSpreadsheet,
    name: 'Protected file',
    text: 'The same format as your upload. Only the chosen columns change; every other column stays as it was.',
  },
  {
    icon: KeyRound,
    name: 'Key (.key)',
    text: isHosted()
      ? 'One key for each cipher you chose, in one file. It is also saved to the key history in this browser.'
      : 'One key for each cipher you chose, in one file. It is also saved to your key history on this computer.',
  },
  {
    icon: FileCheck2,
    name: 'Audit report (.json)',
    text: 'What was found, what was changed and the risk before and after. It never holds raw values.',
  },
];

export function EncryptPanel() {
  const policy = useWorkflow((state) => state.policy);
  const reset = useWorkflow((state) => state.reset);
  const { mutate, isPending, error } = useProcessEncrypt();
  const choices = Object.values(policy);
  const encrypted = choices.filter((choice) => choice.method !== 'none').length;
  const used = CIPHER_METHODS.filter((method) =>
    choices.some((choice) => choice.method === method),
  );
  const gone = error?.code === 'file_not_found' || error?.code === 'expired';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex max-w-prose flex-col gap-1">
        <p className="text-lg">
          {pluralize(encrypted, 'column')} will be encrypted
          {used.length > 0 ? ` with ${used.map((method) => METHOD_LABEL[method]).join(', ')}` : ''}.
          This creates the files below and removes the uploaded original from{' '}
          {isHosted() ? 'the server' : 'this computer'}.
        </p>
        {encrypted === 0 && (
          <p className="text-sm text-muted">
            No column is encrypted, so the file stays as it is and there is no key.
          </p>
        )}
      </div>
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {outputs().map(({ icon: Icon, name, text }) => (
          <li key={name}>
            <Card className="flex h-full flex-col gap-2 p-4">
              <Icon aria-hidden className="size-6" strokeWidth={1.75} />
              <h3 className="text-base">{name}</h3>
              <p className="text-sm text-muted">{text}</p>
            </Card>
          </li>
        ))}
      </ul>
      {error && (
        <ErrorState
          title="Encryption did not finish"
          message={error.message}
          requestId={error.requestId}
          onRetry={
            gone
              ? undefined
              : () => {
                  mutate();
                }
          }
          action={
            gone ? (
              <Button variant="secondary" onClick={reset}>
                Start over
              </Button>
            ) : undefined
          }
        />
      )}
      <div className="flex flex-col gap-3">
        <div>
          <Button
            size="lg"
            loading={isPending}
            icon={<Lock aria-hidden className="size-5" strokeWidth={1.75} />}
            onClick={() => {
              mutate();
            }}
          >
            Encrypt and create files
          </Button>
        </div>
        {isPending && (
          <div role="status" className="flex max-w-md flex-col gap-2">
            <p className="text-sm font-semibold">Detecting, protecting and encrypting…</p>
            <ProgressBar label="Encrypting" />
          </div>
        )}
      </div>
    </div>
  );
}
