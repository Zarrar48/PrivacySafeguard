import { useMutation } from '@tanstack/react-query';
import { Download, KeyRound, RotateCcw } from 'lucide-react';
import { useState } from 'react';

import { ErrorState } from '@/components/feedback/ErrorState';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DataTable } from '@/components/ui/DataTable';
import { Dropzone } from '@/components/ui/Dropzone';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import { TextAreaField } from '@/components/ui/TextField';
import type { ApiError } from '@/lib/apiClient';
import { downloadFromApi } from '@/lib/download';
import { formatCount } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { DecryptResponse } from '@/types/api';

import { decryptFile } from '../api/decrypt';
import { LockIndicator, type LockState } from './LockIndicator';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_KEY_BYTES = 4096;

function Success({ result, onAgain }: { result: DecryptResponse; onAgain: () => void }) {
  const [downloaded, setDownloaded] = useState(false);
  const download = useMutation<void, ApiError, void>({
    mutationFn: () => downloadFromApi(result.download.url, result.download.filename),
    onSuccess: () => {
      setDownloaded(true);
      toast.success(`Downloaded ${result.download.filename}`);
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });
  return (
    <div className="flex flex-col gap-5">
      <p className="text-lg font-semibold">
        Decrypted {formatCount(result.row_count)} rows and {formatCount(result.columns.length)}{' '}
        columns.
      </p>
      <p className="max-w-prose text-muted">
        This is the protected dataset that was encrypted, not the original. Masked, hashed and
        redacted values stay that way.
      </p>
      <DataTable
        label="Decrypted preview"
        columns={result.preview.columns}
        rows={result.preview.rows}
        height={300}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          loading={download.isPending}
          disabled={downloaded}
          icon={<Download aria-hidden className="size-4" strokeWidth={1.75} />}
          onClick={() => {
            download.mutate();
          }}
        >
          Download {result.download.filename}
        </Button>
        <Button
          variant="secondary"
          icon={<RotateCcw aria-hidden className="size-4" strokeWidth={1.75} />}
          onClick={onAgain}
        >
          Decrypt another file
        </Button>
      </div>
      <p className="text-sm text-muted" role="status">
        {downloaded
          ? 'Downloaded. This copy has been removed from the server.'
          : 'You can download the file once. After that the server deletes its copy.'}
      </p>
    </div>
  );
}

export function DecryptPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [keyText, setKeyText] = useState('');
  const [tab, setTab] = useState('file');
  const mutation = useMutation<DecryptResponse, ApiError, void>({
    mutationFn: () => {
      if (!file) throw new Error('Choose an encrypted file first.');
      return decryptFile(file, {
        file: tab === 'file' ? keyFile : null,
        text: tab === 'paste' ? keyText : '',
      });
    },
  });

  const hasKey = tab === 'file' ? keyFile !== null : keyText.trim().length > 0;
  const ready = file !== null && hasKey;
  const lock: LockState = mutation.isPending
    ? 'working'
    : mutation.isSuccess
      ? 'unlocked'
      : mutation.isError
        ? 'failed'
        : ready
          ? 'ready'
          : 'idle';

  const reset = () => {
    mutation.reset();
    setFile(null);
    setKeyFile(null);
    setKeyText('');
  };

  if (mutation.isSuccess) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-4">
          <LockIndicator state="unlocked" />
          <h2 className="text-2xl">Your file is open</h2>
        </div>
        <Success result={mutation.data} onAgain={reset} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <section aria-label="Encrypted file" className="flex flex-col gap-2">
          <h2 className="text-lg">1. Encrypted file</h2>
          <Dropzone
            label="Drop the .pguard file"
            description="The file you received."
            accept={{ 'application/octet-stream': ['.pguard'] }}
            maxBytes={MAX_FILE_BYTES}
            file={file}
            disabled={mutation.isPending}
            onFile={(next) => {
              mutation.reset();
              setFile(next);
            }}
            typeError="Choose a file that ends in .pguard."
            sizeError="This file is larger than 10 MB."
          />
        </section>
        <LockIndicator state={lock} />
        <section aria-label="Key" className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 text-lg">
            <KeyRound aria-hidden className="size-5" strokeWidth={1.75} />
            2. Key
          </h2>
          <Tabs
            value={tab}
            onValueChange={(next) => {
              mutation.reset();
              setTab(next);
            }}
          >
            <TabsList aria-label="Key source">
              <TabsTrigger value="file">Key file</TabsTrigger>
              <TabsTrigger value="paste">Paste key</TabsTrigger>
            </TabsList>
            <TabsContent value="file">
              <Dropzone
                label="Drop the .key file"
                description="The key that came with it."
                accept={{ 'text/plain': ['.key', '.txt'] }}
                maxBytes={MAX_KEY_BYTES}
                file={keyFile}
                disabled={mutation.isPending}
                onFile={(next) => {
                  mutation.reset();
                  setKeyFile(next);
                }}
                typeError="Choose a key file that ends in .key or .txt."
                sizeError="That file is too large to be a key."
                icon={<KeyRound aria-hidden className="size-7 shrink-0" strokeWidth={1.75} />}
              />
            </TabsContent>
            <TabsContent value="paste">
              <TextAreaField
                label="Key text"
                mono
                value={keyText}
                spellCheck={false}
                autoComplete="off"
                disabled={mutation.isPending}
                hint="Paste the text from the .key file."
                onChange={(event) => {
                  mutation.reset();
                  setKeyText(event.target.value);
                }}
              />
            </TabsContent>
          </Tabs>
        </section>
      </div>

      {mutation.isError && (
        <Card className="border-bad p-0">
          <ErrorState
            title="Decryption failed"
            message={mutation.error.message}
            requestId={mutation.error.requestId}
            onRetry={() => {
              mutation.mutate();
            }}
          />
        </Card>
      )}

      <div className="flex flex-col gap-3">
        <div>
          <Button
            size="lg"
            disabled={!ready}
            loading={mutation.isPending}
            onClick={() => {
              mutation.mutate();
            }}
          >
            Decrypt
          </Button>
        </div>
        {mutation.isPending && (
          <div role="status" className="max-w-md">
            <ProgressBar label="Decrypting" />
          </div>
        )}
      </div>
      <p className="max-w-prose text-sm text-muted">
        Decryption restores the protected dataset, not the original. Nothing is uploaded anywhere
        except to the PrivacyGuard backend on this computer.
      </p>
    </div>
  );
}
