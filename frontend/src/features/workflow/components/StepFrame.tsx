import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/Button';

export interface StepFrameProps {
  title: string;
  description?: string;
  children: ReactNode;
  onBack?: () => void;
  backLabel?: string;
  onNext?: () => void;
  nextLabel?: string;
  nextDisabled?: boolean;
}

export function StepFrame({
  title,
  description,
  children,
  onBack,
  backLabel = 'Back',
  onNext,
  nextLabel = 'Continue',
  nextDisabled = false,
}: StepFrameProps) {
  return (
    <section
      aria-labelledby="step-title"
      className="flex animate-[rise-in_200ms_var(--ease-out)_both] flex-col gap-6"
    >
      <header className="flex max-w-prose flex-col gap-1">
        <h2 id="step-title" tabIndex={-1} className="text-3xl outline-none">
          {title}
        </h2>
        {description && <p className="text-muted">{description}</p>}
      </header>
      {children}
      {(onBack ?? onNext) && (
        <footer className="rule flex flex-col gap-3 border-x-0 border-b-0 border-line pt-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          {onBack ? (
            <Button
              variant="ghost"
              icon={<ArrowLeft aria-hidden className="size-4" strokeWidth={1.75} />}
              onClick={onBack}
              className="max-sm:w-full"
            >
              {backLabel}
            </Button>
          ) : (
            <span className="max-sm:hidden" />
          )}
          {onNext && (
            <Button
              disabled={nextDisabled}
              icon={<ArrowRight aria-hidden className="size-4" strokeWidth={1.75} />}
              onClick={onNext}
              className="max-sm:min-h-12 max-sm:w-full"
            >
              {nextLabel}
            </Button>
          )}
        </footer>
      )}
    </section>
  );
}
