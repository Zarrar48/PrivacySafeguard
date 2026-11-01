import { cn } from '@/lib/cn';

export interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      aria-hidden
      className={cn(
        'animate-[pulse-bar_1.4s_ease-in-out_infinite] rounded-sm bg-sunken',
        className,
      )}
    />
  );
}
