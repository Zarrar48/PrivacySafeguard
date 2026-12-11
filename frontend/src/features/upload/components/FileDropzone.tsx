import { FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';

import { ErrorState } from '@/components/feedback/ErrorState';
import { Dropzone } from '@/components/ui/Dropzone';
import { TABLE_ACCEPT, TABLE_EXTENSIONS, TABLE_TYPE_ERROR } from '@/lib/formats';
import { isHosted } from '@/lib/hosting';
import type { FileSummary } from '@/types/api';

import { useUpload } from '../hooks/useUpload';

export const MAX_UPLOAD_MB = 200;

export interface FileDropzoneProps {
  onUploaded?: (summary: FileSummary) => void;
}

export function FileDropzone({ onUploaded }: FileDropzoneProps) {
  const [file, setFile] = useState<File | null>(null);
  const { mutate, reset, isPending, error, progress } = useUpload(onUploaded);

  return (
    <div className="flex flex-col gap-4">
      <Dropzone
        label="Drop a file here"
        description={`${TABLE_EXTENSIONS}, up to ${String(MAX_UPLOAD_MB)} MB. ${isHosted() ? 'It is sent over HTTPS to the PrivacyGuard server only.' : 'The file stays on this computer.'}`}
        accept={TABLE_ACCEPT}
        maxBytes={MAX_UPLOAD_MB * 1024 * 1024}
        file={file}
        disabled={isPending}
        progress={isPending ? (progress ?? 0) : null}
        icon={<FileSpreadsheet aria-hidden className="size-7 shrink-0" strokeWidth={1.75} />}
        typeError={TABLE_TYPE_ERROR}
        sizeError={`This file is larger than ${String(MAX_UPLOAD_MB)} MB. Split it or remove columns you do not need.`}
        onFile={(next) => {
          reset();
          setFile(next);
          if (next) mutate(next);
        }}
      />
      {error && (
        <ErrorState
          title="The file could not be uploaded"
          message={error.message}
          requestId={error.requestId}
          onRetry={
            file
              ? () => {
                  mutate(file);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
