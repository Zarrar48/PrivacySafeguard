import { cn } from '@/lib/cn';

export interface RedactionBarProps {
  width?: string;
  className?: string;
}

export function RedactionBar({ width = '6rem', className }: RedactionBarProps) {
  return (
    <span
      aria-hidden
      className={cn('inline-block h-[0.85em] rounded-[2px] bg-ink align-middle', className)}
      style={{ width }}
    />
  );
}

export interface RedactionWipeProps {
  value: string;
  className?: string;
}

export function RedactionWipe({ value, className }: RedactionWipeProps) {
  return (
    <span
      key={value}
      className={cn('relative inline-block overflow-hidden align-bottom', className)}
    >
      <span className="inline-block animate-[wipe-text_1ms_190ms_both]">{value}</span>
      <span
        aria-hidden
        className="wipe-bar absolute inset-0 bg-ink"
        style={{ animation: 'wipe-sweep 380ms var(--ease-out) both' }}
      />
    </span>
  );
}
