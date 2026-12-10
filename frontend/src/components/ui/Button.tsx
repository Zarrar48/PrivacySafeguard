import { LoaderCircle } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

import { cn } from '@/lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'rule border-ink bg-brand text-on-brand shadow-raised hover:bg-brand-hover active:translate-x-0.5 active:translate-y-0.5 active:shadow-pressed',
  secondary:
    'rule border-ink bg-surface text-fg shadow-raised hover:bg-sunken active:translate-x-0.5 active:translate-y-0.5 active:shadow-pressed',
  danger:
    'rule border-ink bg-bad text-on-brand shadow-raised active:translate-x-0.5 active:translate-y-0.5 active:shadow-pressed',
  ghost: 'rule border-transparent text-fg hover:border-line hover:bg-sunken',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3 text-sm max-sm:min-h-11 pointer-coarse:min-h-11',
  md: 'min-h-11 px-4 text-[15px]',
  lg: 'min-h-12 px-6 text-base',
};

export function buttonStyles({
  variant = 'primary',
  size = 'md',
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}): string {
  return cn(
    'inline-flex items-center justify-center gap-2 rounded-md font-semibold leading-none transition-[transform,box-shadow,background-color,border-color] duration-[120ms] ease-out select-none',
    'disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none',
    VARIANTS[variant],
    SIZES[size],
    className,
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
      className={buttonStyles({ variant, size, className })}
      {...rest}
    >
      {loading ? (
        <LoaderCircle aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />
      ) : (
        icon
      )}
      {children}
    </button>
  );
}
