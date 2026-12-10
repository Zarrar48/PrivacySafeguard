import { Download, KeyRound, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { EmptyState } from '@/components/feedback/EmptyState';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Dialog } from '@/components/ui/Dialog';
import { formatCount, formatDateTime, pluralize } from '@/lib/format';
import { FORMAT_LABEL, LEVEL_LABEL, METHOD_LABEL } from '@/lib/labels';
import type { HistoryEntry } from '@/types/api';

import { keyFilename } from '../api/history';

export interface HistoryListProps {
  entries: HistoryEntry[];
  downloading: string | null;
  deleting: boolean;
  onDownload: (entry: HistoryEntry) => void;
  onDelete: (entry: HistoryEntry, done: () => void) => void;
}

function EntryCard({
  entry,
  downloading,
  onDownload,
  onAskDelete,
}: {
  entry: HistoryEntry;
  downloading: boolean;
  onDownload: () => void;
  onAskDelete: () => void;
}) {
  const { risk_before: before, risk_after: after } = entry;
  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-base break-all">{entry.source_name}</h3>
          <p className="text-sm text-muted">
            {formatDateTime(entry.created_at)}. {FORMAT_LABEL[entry.format]},{' '}
            {pluralize(entry.rows, 'row')} and {pluralize(entry.columns, 'column')}.
          </p>
        </div>
        <Chip tone="success">
          Risk {before.score} ({LEVEL_LABEL[before.level]}) to {after.score} (
          {LEVEL_LABEL[after.level]})
        </Chip>
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted">
          {formatCount(entry.encrypted_columns.length)} encrypted{' '}
          {entry.encrypted_columns.length === 1 ? 'column' : 'columns'} in{' '}
          <span className="font-mono">{entry.output_name}</span>
        </p>
        <ul
          className="flex flex-wrap gap-2"
          aria-label={`Encrypted columns of ${entry.source_name}`}
        >
          {entry.encrypted_columns.map((column) => (
            <li key={column}>
              <Chip className="font-mono">{column}</Chip>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto flex flex-wrap items-center gap-2 text-sm">
          <KeyRound aria-hidden className="size-4" strokeWidth={1.75} />
          <ul aria-label={`Keys of ${entry.source_name}`} className="flex flex-wrap gap-2">
            {entry.keys.map((key) => (
              <li key={key.key_id}>
                <Chip>
                  {METHOD_LABEL[key.algorithm]} <span className="font-mono">{key.key_id}</span>
                </Chip>
              </li>
            ))}
          </ul>
        </div>
        <Button
          variant="secondary"
          loading={downloading}
          icon={<Download aria-hidden className="size-4" strokeWidth={1.75} />}
          onClick={onDownload}
          className="max-w-full"
        >
          <span className="min-w-0 truncate leading-normal">Download {keyFilename(entry)}</span>
        </Button>
        <Button
          variant="ghost"
          aria-label={`Delete the saved key for ${entry.source_name}`}
          icon={<Trash2 aria-hidden className="size-4" strokeWidth={1.75} />}
          onClick={onAskDelete}
        >
          Delete
        </Button>
      </div>
    </Card>
  );
}

export function HistoryList({
  entries,
  downloading,
  deleting,
  onDownload,
  onDelete,
}: HistoryListProps) {
  const [pending, setPending] = useState<HistoryEntry | null>(null);

  if (entries.length === 0) {
    return (
      <EmptyState
        title="No saved keys yet"
        description="Encrypt a file and its key is saved here, so you can open the file again later."
      />
    );
  }

  return (
    <>
      <ul className="flex flex-col gap-4" aria-label="Saved keys">
        {entries.map((entry) => (
          <li key={entry.entry_id}>
            <EntryCard
              entry={entry}
              downloading={downloading === entry.entry_id}
              onDownload={() => {
                onDownload(entry);
              }}
              onAskDelete={() => {
                setPending(entry);
              }}
            />
          </li>
        ))}
      </ul>
      <Dialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title="Delete this saved key?"
        description="Files encrypted with it can then only be opened with a copy of the key you downloaded. This cannot be undone."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setPending(null);
              }}
            >
              Keep key
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              onClick={() => {
                if (pending)
                  onDelete(pending, () => {
                    setPending(null);
                  });
              }}
            >
              Delete key
            </Button>
          </>
        }
      />
    </>
  );
}
