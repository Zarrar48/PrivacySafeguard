import { TriangleAlert } from 'lucide-react';
import { useId, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';

import { cn } from '@/lib/cn';

interface FieldFrameProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
}

const CONTROL =
  'rule w-full rounded-md border-ink bg-surface px-3 text-fg placeholder:text-muted disabled:cursor-not-allowed disabled:opacity-55 aria-[invalid=true]:border-bad';

function describedBy({ id, hint, error }: FieldFrameProps): string | undefined {
  const ids = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean);
  return ids.length > 0 ? ids.join(' ') : undefined;
}

function FieldNotes({ id, hint, error }: FieldFrameProps) {
  return (
    <>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="flex items-center gap-1.5 text-sm text-bad">
          <TriangleAlert aria-hidden className="size-4 shrink-0" strokeWidth={1.75} />
          {error}
        </p>
      )}
    </>
  );
}

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
  mono?: boolean;
}

export function TextField({ label, hint, error, mono, className, ...rest }: TextFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy({ id, label, hint, error })}
        className={cn(CONTROL, 'min-h-11', mono && 'font-mono text-sm', className)}
        {...rest}
      />
      <FieldNotes id={id} label={label} hint={hint} error={error} />
    </div>
  );
}

export interface TextAreaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hint?: string;
  error?: string;
  mono?: boolean;
}

export function TextAreaField({
  label,
  hint,
  error,
  mono,
  className,
  ...rest
}: TextAreaFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy({ id, label, hint, error })}
        className={cn(CONTROL, 'min-h-24 py-2.5', mono && 'font-mono text-sm', className)}
        {...rest}
      />
      <FieldNotes id={id} label={label} hint={hint} error={error} />
    </div>
  );
}
