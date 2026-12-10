import { FileUp, X } from 'lucide-react';
import { useDropzone, type Accept, type FileRejection } from 'react-dropzone';
import { useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/Button';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { cn } from '@/lib/cn';
import { formatBytes } from '@/lib/format';

export interface DropzoneProps {
  label: string;
  description: string;
  accept: Accept;
  maxBytes: number;
  file: File | null;
  onFile: (file: File | null) => void;
  typeError: string;
  sizeError: string;
  disabled?: boolean;
  progress?: number | null;
  icon?: ReactNode;
  className?: string;
}

function messageFor(rejection: FileRejection, typeError: string, sizeError: string): string {
  const code = rejection.errors[0]?.code;
  return code === 'file-too-large' ? sizeError : typeError;
}

export function Dropzone({
  label,
  description,
  accept,
  maxBytes,
  file,
  onFile,
  typeError,
  sizeError,
  disabled = false,
  progress = null,
  icon,
  className,
}: DropzoneProps) {
  const [error, setError] = useState<string | null>(null);
  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    accept,
    maxSize: maxBytes,
    multiple: false,
    disabled,
    noClick: true,
    noKeyboard: true,
    onDropAccepted: (files) => {
      setError(null);
      onFile(files[0] ?? null);
    },
    onDropRejected: (rejections) => {
      const first = rejections[0];
      setError(first ? messageFor(first, typeError, sizeError) : typeError);
    },
  });

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div
        {...getRootProps()}
        className={cn(
          'rule flex flex-col items-start gap-3 rounded-lg border-dashed border-ink p-5 transition-colors duration-[120ms]',
          isDragActive ? 'bg-brand text-on-brand' : 'bg-surface',
          disabled && 'opacity-55',
        )}
      >
        <input {...getInputProps()} aria-label={label} />
        {file ? (
          <div className="flex w-full flex-col gap-3">
            <div className="flex items-center gap-3">
              {icon ?? <FileUp aria-hidden className="size-6 shrink-0" strokeWidth={1.75} />}
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{file.name}</p>
                <p className="text-sm text-muted">{formatBytes(file.size)}</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Remove ${file.name}`}
                disabled={disabled}
                className="size-11 shrink-0 px-0"
                icon={<X aria-hidden className="size-4" strokeWidth={1.75} />}
                onClick={() => {
                  setError(null);
                  onFile(null);
                }}
              />
            </div>
            {progress !== null && <ProgressBar label={`Uploading ${file.name}`} value={progress} />}
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              {icon ?? <FileUp aria-hidden className="size-7" strokeWidth={1.75} />}
              <div>
                <p className="text-lg font-semibold">
                  {isDragActive ? 'Drop the file here' : label}
                </p>
                <p className={cn('text-sm', isDragActive ? 'text-on-brand' : 'text-muted')}>
                  {description}
                </p>
              </div>
            </div>
            <Button variant="secondary" onClick={open} disabled={disabled}>
              Choose a file
            </Button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
