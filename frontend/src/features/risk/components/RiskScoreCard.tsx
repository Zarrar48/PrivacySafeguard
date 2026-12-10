import { CircleCheck, Info, OctagonAlert, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Card } from '@/components/ui/Card';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { RiskMeter, riskTextClass } from '@/components/ui/RiskMeter';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { ENTITY_LABEL, LEVEL_LABEL } from '@/lib/labels';
import type { Risk, RiskLevel } from '@/types/api';

const LEVEL_ICON: Record<RiskLevel, ReactNode> = {
  low: <CircleCheck aria-hidden className="size-3.5" strokeWidth={1.75} />,
  medium: <Info aria-hidden className="size-3.5" strokeWidth={1.75} />,
  high: <TriangleAlert aria-hidden className="size-3.5" strokeWidth={1.75} />,
  critical: <OctagonAlert aria-hidden className="size-3.5" strokeWidth={1.75} />,
};

const LEVEL_TONE: Record<RiskLevel, ChipTone> = {
  low: 'success',
  medium: 'warning',
  high: 'warning',
  critical: 'danger',
};

export interface RiskScoreCardProps {
  title: string;
  risk: Risk;
  previous?: Risk | null;
  className?: string;
}

function Drivers({ risk }: { risk: Risk }) {
  if (risk.drivers.length === 0) {
    return <p className="text-muted">No column adds measurable risk.</p>;
  }
  const parts = risk.drivers.map((driver) => `${driver.column} (${String(driver.points)})`);
  const list =
    parts.length > 1
      ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1) ?? ''}`
      : (parts[0] ?? '');
  return <p>Most of the risk comes from {list}.</p>;
}

export function RiskScoreCard({ title, risk, previous = null, className }: RiskScoreCardProps) {
  const columns = [...risk.columns].sort((a, b) => b.points - a.points);
  return (
    <Card
      raised
      className={cn('grid gap-8 p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]', className)}
    >
      <section aria-label={title} className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg">{title}</h3>
          <Tooltip content="Risk = Sensitivity × Exposure × Confidence × Uniqueness. Each column is scored from 0 to 1, then the file gets a 0 to 100 score that weighs the riskiest column most.">
            <button
              type="button"
              aria-label="How the score is calculated"
              className="grid size-11 shrink-0 place-items-center rounded-md hover:bg-sunken"
            >
              <Info aria-hidden className="size-5" strokeWidth={1.75} />
            </button>
          </Tooltip>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <p
            className={cn(
              'text-7xl leading-none font-extrabold tracking-tight',
              riskTextClass(risk.level),
            )}
          >
            <AnimatedNumber value={risk.score} />
            <span className="sr-only"> out of 100</span>
          </p>
          <Chip
            tone={LEVEL_TONE[risk.level]}
            icon={LEVEL_ICON[risk.level]}
            className="mb-1.5 text-sm"
          >
            {LEVEL_LABEL[risk.level]} risk
          </Chip>
        </div>
        <RiskMeter
          score={risk.score}
          previous={previous?.score ?? null}
          previousLabel="Before"
          scoreLabel={previous ? 'After' : 'Now'}
        />
        <Drivers risk={risk} />
      </section>
      <section aria-label="Contribution by column" className="flex flex-col gap-3">
        <h3 className="text-lg">Contribution by column</h3>
        {columns.length === 0 ? (
          <p className="text-muted">No sensitive columns were detected.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {columns.map((column) => (
              <li key={column.column} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span>
                    <span className="font-mono font-semibold">{column.column}</span>{' '}
                    <span className="text-muted">{ENTITY_LABEL[column.entity_type]}</span>
                  </span>
                  <span className="font-semibold tabular">{column.points}</span>
                </div>
                <div
                  role="img"
                  aria-label={`${column.column}: ${String(column.points)} points`}
                  className="rule h-3 overflow-hidden rounded-sm border-ink bg-sunken"
                >
                  <div
                    className="h-full bg-ink"
                    style={{ width: `${String(Math.max(column.points, 1))}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Card>
  );
}
