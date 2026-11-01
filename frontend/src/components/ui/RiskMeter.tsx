import { ChevronDown } from 'lucide-react';

import { cn } from '@/lib/cn';
import { LEVEL_LABEL } from '@/lib/labels';
import type { RiskLevel } from '@/types/api';

const LEVELS: RiskLevel[] = ['low', 'medium', 'high', 'critical'];
const SEGMENT = 25;

const FILL: Record<RiskLevel, string> = {
  low: 'bg-risk-low-fill',
  medium: 'bg-risk-medium-fill',
  high: 'bg-risk-high-fill',
  critical: 'bg-risk-critical-fill',
};

const TEXT: Record<RiskLevel, string> = {
  low: 'text-risk-low',
  medium: 'text-risk-medium',
  high: 'text-risk-high',
  critical: 'text-risk-critical',
};

export function levelOf(score: number): RiskLevel {
  if (score <= 25) return 'low';
  if (score <= 50) return 'medium';
  if (score <= 75) return 'high';
  return 'critical';
}

export function riskTextClass(level: RiskLevel): string {
  return TEXT[level];
}

export interface RiskMeterProps {
  score: number;
  previous?: number | null;
  previousLabel?: string;
  scoreLabel?: string;
  className?: string;
}

function Marker({ at, label, strong }: { at: number; label: string; strong: boolean }) {
  return (
    <div
      aria-hidden
      className="absolute -top-8 flex -translate-x-1/2 flex-col items-center transition-[left] duration-300 ease-out"
      style={{ left: `${String(Math.min(Math.max(at, 0), 100))}%` }}
    >
      <span
        className={cn('text-xs font-semibold whitespace-nowrap', strong ? 'text-fg' : 'text-muted')}
      >
        {label}
      </span>
      <ChevronDown className="-mt-0.5 size-4" strokeWidth={strong ? 3 : 1.75} />
    </div>
  );
}

export function RiskMeter({
  score,
  previous = null,
  previousLabel = 'Before',
  scoreLabel = 'Now',
  className,
}: RiskMeterProps) {
  const level = levelOf(score);
  return (
    <div className={cn('pt-9', className)}>
      <div
        role="meter"
        aria-label="Privacy risk score"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={score}
        aria-valuetext={`${String(score)} out of 100, ${LEVEL_LABEL[level]} risk`}
        className="relative flex h-5 gap-1"
      >
        {LEVELS.map((segmentLevel, index) => {
          const filled = Math.min(Math.max((score - index * SEGMENT) / SEGMENT, 0), 1) * 100;
          return (
            <div
              key={segmentLevel}
              className="rule relative flex-1 overflow-hidden rounded-sm border-ink bg-sunken"
            >
              <div
                className={cn(
                  'h-full transition-[width] duration-300 ease-out',
                  FILL[segmentLevel],
                )}
                style={{ width: `${String(filled)}%` }}
              />
            </div>
          );
        })}
        {previous !== null && <Marker at={previous} label={previousLabel} strong={false} />}
        <Marker at={score} label={scoreLabel} strong />
      </div>
      <div aria-hidden className="mt-2 flex gap-1 text-xs text-muted">
        {LEVELS.map((segmentLevel) => (
          <span key={segmentLevel} className="flex-1 text-center">
            {LEVEL_LABEL[segmentLevel]}
          </span>
        ))}
      </div>
    </div>
  );
}
