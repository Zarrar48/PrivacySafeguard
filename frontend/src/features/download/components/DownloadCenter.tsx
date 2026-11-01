import { Download, FileCheck2, Lock, RotateCcw, Trash2 } from 'lucide-react';
import { useState, type ElementType } from 'react';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { RiskMeter } from '@/components/ui/RiskMeter';
import { Stamp } from '@/components/ui/Stamp';
import { formatBytes, formatDateTime } from '@/lib/format';
import { LEVEL_LABEL } from '@/lib/labels';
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
        >
          Download {link.filename}
        </Button>
      </div>
    </Card>
  );
}

export function DownloadCenter({ result }: { result: ProcessEncryptResponse }) {
  const startOver = useStartOver();
  const [confirming, setConfirming] = useState(false);
  const purge = usePurge();
  const key = useKeyText(result.job_id, result.downloads.key.url, true);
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

      <KeyVault
        keyText={key.data}
        loading={key.isPending}
        errorMessage={key.error?.message}
        expiresAt={result.key_expires_at}
        filename={result.downloads.key.filename}
      />

      <section aria-label="Files" className="grid gap-4 md:grid-cols-2">
        <FileCard
          icon={Lock}
          title="Encrypted file"
          link={result.downloads.encrypted}
          note={`Available until ${formatDateTime(result.file_expires_at)}.`}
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
        description="The encrypted file, the audit report and the key are deleted from this computer. Anything you have not downloaded yet is gone."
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
