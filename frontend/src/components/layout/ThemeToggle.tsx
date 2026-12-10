import { Monitor, Moon, Sun } from 'lucide-react';
import type { ReactNode } from 'react';

import { buttonStyles } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { useTheme, type ThemePreference } from '@/hooks/useTheme';

interface ThemeOption {
  value: ThemePreference;
  label: string;
  icon: ReactNode;
}

const SYSTEM: ThemeOption = {
  value: 'system',
  label: 'System theme',
  icon: <Monitor aria-hidden className="size-4" strokeWidth={1.75} />,
};
const LIGHT: ThemeOption = {
  value: 'light',
  label: 'Light theme',
  icon: <Sun aria-hidden className="size-4" strokeWidth={1.75} />,
};
const DARK: ThemeOption = {
  value: 'dark',
  label: 'Dark theme',
  icon: <Moon aria-hidden className="size-4" strokeWidth={1.75} />,
};

const OPTIONS = [SYSTEM, LIGHT, DARK];
const CURRENT: Record<ThemePreference, ThemeOption> = { system: SYSTEM, light: LIGHT, dark: DARK };
const NEXT: Record<ThemePreference, ThemeOption> = { system: LIGHT, light: DARK, dark: SYSTEM };

export function ThemeToggle() {
  const { preference, setPreference } = useTheme();
  const current = CURRENT[preference];
  const next = NEXT[preference];
  return (
    <>
      <button
        type="button"
        aria-label={`${current.label}. Switch to ${next.label.toLowerCase()}`}
        title={`Switch to ${next.label.toLowerCase()}`}
        className={buttonStyles({
          variant: 'secondary',
          size: 'sm',
          className: 'size-11 shrink-0 px-0 sm:hidden',
        })}
        onClick={() => {
          setPreference(next.value);
        }}
      >
        {current.icon}
      </button>
      <SegmentedControl
        label="Color theme"
        iconOnly
        value={preference}
        options={OPTIONS}
        onValueChange={setPreference}
        className="max-sm:hidden"
      />
    </>
  );
}
