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
import { forgetSessionOn, UnlockGate, useVaultToken } from '@/features/vault';
import type { ApiError } from '@/lib/apiClient';
import { downloadFromApi } from '@/lib/download';
import { formatCount, pluralize } from '@/lib/format';
import { TABLE_ACCEPT, TABLE_EXTENSIONS, TABLE_TYPE_ERROR } from '@/lib/formats';
import { isHosted } from '@/lib/hosting';
import { toast } from '@/lib/toast';
import type { DecryptResponse } from '@/types/api';

import { decryptFile, type KeyInput } from '../api/decrypt';
import { LockIndicator, type LockState } from './LockIndicator';

export const MAX_DECRYPT_MB = 1024;
const MAX_FILE_BYTES = MAX_DECRYPT_MB * 1024 * 1024;
const MAX_KEY_BYTES = 16_384;

type KeyTab = KeyInput['source'];

function chosenKey(
  tab: KeyTab,
  keyFile: File | null,
  keyText: string,
  token: string | null,
): KeyInput | null {
  if (tab === 'file') return keyFile ? { source: 'file', file: keyFile } : null;
  if (tab === 'paste') return keyText.trim() ? { source: 'paste', text: keyText } : null;
  return token ? { source: 'saved', token } : null;
}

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
        Restored {pluralize(result.decrypted_cells, 'value')} in{' '}
        {pluralize(result.decrypted_columns.length, 'column')} across{' '}
        {formatCount(result.row_count)} rows.
      </p>
      <p className="max-w-prose text-muted">
        Encrypted columns are back to their original values and every other column is untouched.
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
          className="max-w-full max-sm:w-full"
        >
          <span className="min-w-0 truncate leading-normal">
            Download {result.download.filename}
          </span>
        </Button>
        <Button
          variant="secondary"
          icon={<RotateCcw aria-hidden className="size-4" strokeWidth={1.75} />}
          onClick={onAgain}
          className="max-sm:w-full"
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
  const [tab, setTab] = useState<KeyTab>('file');
  const token = useVaultToken();
  const key = chosenKey(tab, keyFile, keyText, token);
  const mutation = useMutation<DecryptResponse, ApiError, void>({
    mutationFn: () => {
      if (!file || !key) throw new Error('Choose an encrypted file and a key first.');
      return decryptFile(file, key);
    },
    onError: forgetSessionOn,
  });

  const hasKey = key !== null;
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
      <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <section aria-label="Encrypted file" className="flex flex-col gap-2">
          <h2 className="text-lg">1. Encrypted file</h2>
          <Dropzone
            label="Drop the encrypted file"
            description={`${TABLE_EXTENSIONS} with encrypted columns, up to ${String(MAX_DECRYPT_MB)} MB.`}
            accept={TABLE_ACCEPT}
            maxBytes={MAX_FILE_BYTES}
            file={file}
            disabled={mutation.isPending}
            onFile={(next) => {
              mutation.reset();
              setFile(next);
            }}
            typeError={TABLE_TYPE_ERROR}
            sizeError={`This file is larger than ${String(MAX_DECRYPT_MB)} MB.`}
          />
        </section>
        <LockIndicator
          state={lock}
          className="justify-self-center max-md:size-14 max-md:[&>svg]:size-7"
        />
        <section aria-label="Key" className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 text-lg">
            <KeyRound aria-hidden className="size-5" strokeWidth={1.75} />
            2. Key
          </h2>
          <Tabs
            value={tab}
            onValueChange={(next) => {
              mutation.reset();
              setTab(next as KeyTab);
            }}
          >
            <TabsList aria-label="Key source">
              <TabsTrigger value="file">Key file</TabsTrigger>
              <TabsTrigger value="paste">Paste key</TabsTrigger>
              <TabsTrigger value="saved">Saved key</TabsTrigger>
            </TabsList>
            <TabsContent value="file">
              <Dropzone
                label="Drop the .key file"
                description="The key file that came with it. It can hold several keys."
                accept={{ 'text/plain': ['.key', '.txt'], 'application/json': ['.json'] }}
                maxBytes={MAX_KEY_BYTES}
                file={keyFile}
                disabled={mutation.isPending}
                onFile={(next) => {
                  mutation.reset();
                  setKeyFile(next);
                }}
                typeError="Choose a key file that ends in .key, .json or .txt."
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
                hint="Paste the whole .key file, or a single key such as an RSA private key."
                onChange={(event) => {
                  mutation.reset();
                  setKeyText(event.target.value);
                }}
              />
            </TabsContent>
            <TabsContent value="saved">
              <UnlockGate title="Use a saved key" compact>
                <p className="text-sm text-muted">
                  PrivacyGuard picks the saved key that matches this file from your key history.
                </p>
              </UnlockGate>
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
            className="max-sm:w-full"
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
        Decryption restores the encrypted columns to their original values and keeps the file
        format.{' '}
        {isHosted()
          ? 'The file goes over HTTPS to the PrivacyGuard server only, and the result is deleted after you download it.'
          : 'Nothing is uploaded anywhere except to the PrivacyGuard backend on this computer.'}
      </p>
    </div>
  );
}
