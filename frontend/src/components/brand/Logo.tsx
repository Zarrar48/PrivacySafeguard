import horizontalDark from '@/assets/brand/privacyguard-logo-dark.svg';
import horizontalLight from '@/assets/brand/privacyguard-logo.svg';
import markDark from '@/assets/brand/privacyguard-mark-dark.svg';
import markLight from '@/assets/brand/privacyguard-mark.svg';
import stackedDark from '@/assets/brand/privacyguard-logo-stacked-dark.svg';
import stackedLight from '@/assets/brand/privacyguard-logo-stacked.svg';
import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/lib/cn';

export type LogoVariant = 'horizontal' | 'stacked' | 'mark';
export type LogoTheme = 'auto' | 'light' | 'dark';

const SOURCES: Record<LogoVariant, Record<'light' | 'dark', string>> = {
  horizontal: { light: horizontalLight, dark: horizontalDark },
  stacked: { light: stackedLight, dark: stackedDark },
  mark: { light: markLight, dark: markDark },
};

export interface LogoProps {
  variant?: LogoVariant;
  theme?: LogoTheme;
  className?: string;
}

export function Logo({ variant = 'horizontal', theme = 'auto', className }: LogoProps) {
  const { resolved } = useTheme();
  const active = theme === 'auto' ? resolved : theme;
  return (
    <img
      src={SOURCES[variant][active]}
      alt="PrivacyGuard"
      className={cn('block h-9 w-auto', className)}
      draggable={false}
    />
  );
}
