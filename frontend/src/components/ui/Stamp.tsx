import { motion } from 'motion/react';

import { cn } from '@/lib/cn';

export type StampTone = 'brand' | 'ink' | 'success' | 'danger';

export interface StampProps {
  label: string;
  tone?: StampTone;
  tilt?: number;
  className?: string;
}

const TONES: Record<StampTone, string> = {
  brand: 'bg-brand text-on-brand',
  ink: 'bg-ink text-page',
  success: 'bg-ok text-page',
  danger: 'bg-bad text-on-brand',
};

export function Stamp({ label, tone = 'brand', tilt = -3, className }: StampProps) {
  return (
    <motion.span
      initial={{ opacity: 0, scale: 1.45, rotate: tilt - 6 }}
      animate={{ opacity: 1, scale: 1, rotate: tilt }}
      transition={{ duration: 0.32, ease: [0.34, 1.56, 0.64, 1] }}
      className={cn(
        'rule inline-flex items-center rounded-sm border-ink px-2 py-0.5 font-mono text-xs font-extrabold tracking-wider',
        TONES[tone],
        className,
      )}
    >
      {label}
    </motion.span>
  );
}
