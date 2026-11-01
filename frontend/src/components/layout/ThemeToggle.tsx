import { Monitor, Moon, Sun } from 'lucide-react';

import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { useTheme, type ThemePreference } from '@/hooks/useTheme';

const OPTIONS = [
  {
    value: 'system',
    label: 'System theme',
    icon: <Monitor aria-hidden className="size-4" strokeWidth={1.75} />,
  },
  {
    value: 'light',
    label: 'Light theme',
    icon: <Sun aria-hidden className="size-4" strokeWidth={1.75} />,
  },
  {
    value: 'dark',
    label: 'Dark theme',
    icon: <Moon aria-hidden className="size-4" strokeWidth={1.75} />,
  },
] satisfies { value: ThemePreference; label: string; icon: React.ReactNode }[];

export function ThemeToggle() {
  const { preference, setPreference } = useTheme();
  return (
    <SegmentedControl
      label="Color theme"
      iconOnly
      value={preference}
      options={OPTIONS}
      onValueChange={setPreference}
    />
  );
}
