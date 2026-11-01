import { FileCheck2, KeyRound, Lock } from 'lucide-react';

import { ErrorState } from '@/components/feedback/ErrorState';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { useWorkflow } from '@/features/workflow';
import { pluralize } from '@/lib/format';

import { useProcessEncrypt } from '../hooks/useJobs';

const OUTPUTS = [
  {
    icon: Lock,
    name: 'Encrypted file (.pguard)',
    text: 'The protected data, compressed and encrypted.',
  },
  {
    icon: KeyRound,
    name: 'Key (.key)',
    text: 'The only way to decrypt the file. Keep it apart from the file.',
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
  const changed = Object.values(policy).filter((choice) => choice.method !== 'none').length;
  const gone = error?.code === 'file_not_found' || error?.code === 'expired';

  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-prose text-lg">
        {pluralize(changed, 'column')} will be changed. Encrypting creates three files and removes
        the uploaded original from this computer.
      </p>
      <ul className="grid gap-4 md:grid-cols-3">
        {OUTPUTS.map(({ icon: Icon, name, text }) => (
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
