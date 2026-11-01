import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

export interface CountdownRingProps {
  ratio: number;
  label: string;
  expired?: boolean;
  size?: number;
  children?: ReactNode;
}

const STROKE = 5;

export function CountdownRing({
  ratio,
  label,
  expired = false,
  size = 72,
  children,
}: CountdownRingProps) {
  const radius = (size - STROKE) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(Math.max(ratio, 0), 1);
  return (
    <div
      role="img"
      aria-label={label}
      className="relative grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${String(size)} ${String(size)}`}
        className="-rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={STROKE}
          className="stroke-line"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={STROKE}
          strokeLinecap="butt"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped)}
          className={cn(
            'transition-[stroke-dashoffset] duration-1000 ease-linear',
            expired ? 'stroke-bad' : 'stroke-brand',
          )}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-xs font-semibold tabular">
        {children}
      </div>
    </div>
  );
}
