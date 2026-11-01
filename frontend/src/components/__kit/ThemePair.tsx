import type { ReactNode } from 'react';

export interface ThemePairProps {
  title: string;
  children: ReactNode;
}

export function ThemePair({ title, children }: ThemePairProps) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-xl">{title}</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        {(['light', 'dark'] as const).map((theme) => (
          <div
            key={theme}
            data-theme={theme}
            className="rule flex flex-col gap-4 rounded-lg border-line bg-page p-5 text-fg"
          >
            <p className="text-sm font-semibold text-muted">{theme} theme</p>
            {children}
          </div>
        ))}
      </div>
    </section>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted">{label}</p>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}
