import { Check } from 'lucide-react';
import type { ReactNode } from 'react';

import { ProgressBar } from '@/components/ui/ProgressBar';
import { cn } from '@/lib/cn';

export type RailState = 'done' | 'active' | 'todo';

export interface RailStep {
  id: string;
  label: string;
  icon: ReactNode;
  state: RailState;
  available?: boolean;
}

export interface SideRailProps {
  steps: RailStep[];
  onSelect: (id: string) => void;
  busy?: boolean;
}

function Node({ step }: { step: RailStep }) {
  return (
    <span
      className={cn(
        'rule relative grid size-9 shrink-0 place-items-center rounded-full border-ink',
        step.state === 'done' && 'bg-brand text-on-brand',
        step.state === 'active' && 'bg-surface text-fg',
        step.state === 'todo' && 'bg-surface text-muted',
      )}
    >
      {step.state === 'done' ? <Check aria-hidden className="size-4" strokeWidth={3} /> : step.icon}
      {step.state === 'active' && (
        <span
          aria-hidden
          className="absolute -inset-1 rounded-full border-2 border-brand animate-[ring-pulse_1.6s_ease-out_infinite]"
        />
      )}
    </span>
  );
}

export function SideRail({ steps, onSelect, busy = false }: SideRailProps) {
  const activeIndex = Math.max(
    steps.findIndex((step) => step.state === 'active'),
    0,
  );
  const active = steps[activeIndex];
  return (
    <>
      <div className="flex flex-col gap-2 lg:hidden">
        <p className="text-sm font-semibold">
          Step {activeIndex + 1} of {steps.length}: {active?.label}
        </p>
        <ProgressBar
          label="Workflow progress"
          value={Math.round(((activeIndex + 1) / steps.length) * 100)}
        />
      </div>
      <nav aria-label="Workflow steps" className="relative hidden lg:block">
        <ol className="relative flex flex-col gap-1">
          {steps.map((step, index) => (
            <li key={step.id} className="relative">
              {index < steps.length - 1 && (
                <span
                  aria-hidden
                  className={cn(
                    'absolute top-9 left-[17px] h-[calc(100%-1.25rem)] w-0.5',
                    step.state === 'done' ? 'bg-brand' : 'bg-line',
                  )}
                />
              )}
              <button
                type="button"
                disabled={step.state === 'todo' && step.available !== true}
                aria-current={step.state === 'active' ? 'step' : undefined}
                onClick={() => {
                  onSelect(step.id);
                }}
                className={cn(
                  'flex min-h-11 w-full items-center gap-3 rounded-md py-1.5 pr-3 text-left font-semibold',
                  step.state === 'todo' && step.available !== true
                    ? 'cursor-not-allowed text-muted'
                    : 'hover:bg-sunken',
                )}
              >
                <Node step={step} />
                {step.label}
              </button>
            </li>
          ))}
        </ol>
        {busy && (
          <span
            aria-hidden
            className="absolute left-[14px] size-2 animate-[packet-travel_1.2s_linear_infinite] bg-ink"
          />
        )}
      </nav>
    </>
  );
}
