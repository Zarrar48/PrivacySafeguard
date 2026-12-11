import { Download, FileCheck2, FileSpreadsheet, RotateCcw, Trash2 } from 'lucide-react';
import { useState, type ElementType } from 'react';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Dialog } from '@/components/ui/Dialog';
import { RiskMeter } from '@/components/ui/RiskMeter';
import { Stamp } from '@/components/ui/Stamp';
import { currentLock } from '@/features/vault';
import { formatBytes, formatDateTime } from '@/lib/format';
import { FORMAT_LABEL, LEVEL_LABEL } from '@/lib/labels';
import { isHosted } from '@/lib/hosting';
import type { DownloadLink, ProcessEncryptResponse } from '@/types/api';

import { useDownload, useKeyText, usePurge, useStartOver } from '../hooks/useJobs';
import { KeyVault } from './KeyVault';

function FileCard({
  icon: Icon,
  title,
  link,
  note,
}: {
  icon: ElementType;
  title: string;
  link: DownloadLink;
  note: string;
}) {
  const { mutate, isPending } = useDownload();
  return (
    <Card className="flex flex-col gap-3 p-5">
      <Icon aria-hidden className="size-6" strokeWidth={1.75} />
      <div>
        <h3 className="text-base">{title}</h3>
        <p className="font-mono text-sm break-all">{link.filename}</p>
        <p className="text-sm text-muted">
          {link.size_bytes === null ? '' : `${formatBytes(link.size_bytes)}. `}
          {note}
        </p>
      </div>
      <div>
        <Button
          variant="secondary"
          loading={isPending}
          icon={<Download aria-hidden className="size-4" strokeWidth={1.75} />}
          onClick={() => {
            mutate({ url: link.url, filename: link.filename });
          }}
          className="max-w-full max-sm:w-full"
        >
          <span className="min-w-0 truncate leading-normal">
            Download <span className="max-sm:sr-only">{link.filename}</span>
          </span>
        </Button>
      </div>
    </Card>
  );
}

export function DownloadCenter({ result }: { result: ProcessEncryptResponse }) {
  const startOver = useStartOver();
  const [confirming, setConfirming] = useState(false);
  const purge = usePurge();
  const keyLink = result.downloads.key;
  const key = useKeyText(result.job_id, keyLink?.url ?? '', keyLink !== null);
  const { risk_before: before, risk_after: after } = result;

  return (
    <div className="flex flex-col gap-8">
      <section aria-label="Risk result" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Stamp label="PROTECTED" tone="success" />
          <p className="text-lg font-semibold">
            Risk dropped from {before.score} ({LEVEL_LABEL[before.level]}) to {after.score} (
            {LEVEL_LABEL[after.level]}).
          </p>
        </div>
        <div className="max-w-xl">
          <RiskMeter
            score={after.score}
            previous={before.score}
            previousLabel="Before"
            scoreLabel="After"
          />
        </div>
      </section>

      {keyLink && result.keys.length > 0 ? (
        <KeyVault
          keyText={key.data}
          loading={key.isPending}
          errorMessage={key.error?.message}
          keys={result.keys}
          saved={result.key_saved}
          lockName={currentLock().name}
          filename={keyLink.filename}
        />
      ) : (
        <Card tone="sunken" className="flex flex-col gap-1 p-5">
          <h3 className="text-base">No key for this file</h3>
          <p className="max-w-prose text-sm text-muted">
            No column was encrypted, so the file is the same as your upload and there is nothing to
            decrypt.
          </p>
        </Card>
      )}

      {result.encrypted_columns.length > 0 && (
        <section aria-label="Encrypted columns" className="flex flex-col gap-2">
          <h3 className="text-base">Encrypted columns</h3>
          <ul className="flex flex-wrap gap-2">
            {result.encrypted_columns.map((column) => (
              <li key={column}>
                <Chip className="font-mono">{column}</Chip>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Files" className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FileCard
          icon={FileSpreadsheet}
          title={`Protected file (${FORMAT_LABEL[result.format]})`}
          link={result.downloads.protected}
          note={`Opens in any spreadsheet app. Available until ${formatDateTime(result.file_expires_at)}.`}
        />
        <FileCard
          icon={FileCheck2}
          title="Audit report"
          link={result.downloads.audit}
          note="No raw values inside."
        />
      </section>

      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          icon={<RotateCcw aria-hidden className="size-4" strokeWidth={1.75} />}
          onClick={startOver}
        >
          Start over
        </Button>
        <Button
          variant="danger"
          icon={<Trash2 aria-hidden className="size-4" strokeWidth={1.75} />}
          onClick={() => {
            setConfirming(true);
          }}
        >
          Purge now
        </Button>
      </div>

      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Purge these files now?"
        description={
          isHosted()
            ? 'The protected file, the audit report and the key are deleted from the server. Keys saved in this browser stay. Anything you have not downloaded yet is gone.'
            : 'The protected file and the audit report are deleted from this computer. The key stays in your key history. Anything you have not downloaded yet is gone.'
        }
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setConfirming(false);
              }}
            >
              Keep files
            </Button>
            <Button
              variant="danger"
              loading={purge.isPending}
              onClick={() => {
                purge.mutate(result.job_id, {
                  onSettled: () => {
                    setConfirming(false);
                  },
                });
              }}
            >
              Purge now
            </Button>
          </>
        }
      />
    </div>
  );
}
