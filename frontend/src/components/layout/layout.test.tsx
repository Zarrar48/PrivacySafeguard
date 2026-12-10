import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { Logo } from '@/components/brand/Logo';
import { RedactionBar, RedactionWipe } from '@/components/brand/RedactionBar';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { AppShell } from '@/components/layout/AppShell';
import { SideRail, type RailStep } from '@/components/layout/SideRail';
import { setThemePreference } from '@/hooks/useTheme';

function renderShell(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppShell status={<span>Backend connected</span>} banner={<div role="alert">Offline</div>}>
        <h1>Page</h1>
      </AppShell>
    </MemoryRouter>,
  );
}

describe('AppShell', () => {
  it('has a skip link, one main landmark, primary navigation and a footer', () => {
    renderShell();
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main');
    expect(screen.getAllByRole('main')).toHaveLength(1);
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    const links = within(nav).getAllByRole('link');
    expect(links).toHaveLength(4);
    ['Home', 'Protect & Encrypt', 'Decrypt', 'History'].forEach((name, index) => {
      expect(within(nav).getByRole('link', { name })).toBe(links[index]);
    });
    expect(within(nav).getByText('Protect')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('contentinfo')).toHaveTextContent('Nothing leaves your machine.');
    expect(screen.getByText('Backend connected')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Offline');
  });

  it('marks the current page in the navigation', () => {
    renderShell('/decrypt');
    expect(screen.getByRole('link', { name: 'Decrypt' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('switches the theme from the header', async () => {
    renderShell();
    await userEvent.click(screen.getByRole('radio', { name: 'Dark theme' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    setThemePreference('system');
  });

  it('cycles the theme from the compact phone button', async () => {
    renderShell();
    const root = document.documentElement;
    await userEvent.click(
      screen.getByRole('button', { name: 'System theme. Switch to light theme' }),
    );
    expect(root.getAttribute('data-theme')).toBe('light');
    await userEvent.click(
      screen.getByRole('button', { name: 'Light theme. Switch to dark theme' }),
    );
    expect(root.getAttribute('data-theme')).toBe('dark');
    await userEvent.click(
      screen.getByRole('button', { name: 'Dark theme. Switch to system theme' }),
    );
    expect(root.hasAttribute('data-theme')).toBe(false);
  });
});

const STEPS: RailStep[] = [
  { id: 'upload', label: 'Upload', icon: <span>1</span>, state: 'done' },
  { id: 'detect', label: 'Detect', icon: <span>2</span>, state: 'active' },
  { id: 'risk', label: 'Risk', icon: <span>3</span>, state: 'todo' },
];

describe('SideRail', () => {
  it('marks the active step and blocks steps that are not reachable yet', async () => {
    const onSelect = vi.fn();
    render(<SideRail steps={STEPS} onSelect={onSelect} />);
    const rail = screen.getByRole('navigation', { name: 'Workflow steps' });
    expect(within(rail).getByRole('button', { name: /Detect/ })).toHaveAttribute(
      'aria-current',
      'step',
    );
    expect(within(rail).getByRole('button', { name: /Risk/ })).toBeDisabled();
    await userEvent.click(within(rail).getByRole('button', { name: /Upload/ }));
    expect(onSelect).toHaveBeenCalledWith('upload');
    expect(screen.getByText('Step 2 of 3: Detect')).toBeInTheDocument();
  });
});

describe('Logo', () => {
  it('uses the light lockup on light themes and the dark lockup on dark ones', () => {
    const { rerender } = render(<Logo />);
    const light = screen.getByRole('img', { name: 'PrivacyGuard' }).getAttribute('src');
    rerender(<Logo theme="dark" />);
    const dark = screen.getByRole('img', { name: 'PrivacyGuard' }).getAttribute('src');
    expect(light).toContain('privacyguard-logo.svg');
    expect(dark).toContain('privacyguard-logo-dark.svg');
  });

  it('follows the active theme in auto mode and supports every variant', () => {
    function source(element: ReactElement): string | null {
      const view = render(element);
      const value = screen.getByRole('img').getAttribute('src');
      view.unmount();
      return value;
    }
    const lightMark = source(<Logo variant="mark" theme="light" />);
    const darkMark = source(<Logo variant="mark" theme="dark" />);
    expect(lightMark).not.toBe(darkMark);
    setThemePreference('dark');
    expect(source(<Logo variant="mark" />)).toBe(darkMark);
    setThemePreference('light');
    expect(source(<Logo variant="mark" />)).toBe(lightMark);
    expect(source(<Logo variant="stacked" theme="light" />)).not.toBe(
      source(<Logo variant="stacked" theme="dark" />),
    );
    setThemePreference('system');
  });
});
describe('Redaction motif', () => {
  it('hides decorative bars from assistive technology', () => {
    const { container } = render(<RedactionBar />);
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('keeps the revealed value readable', () => {
    render(<RedactionWipe value="35202-*******-*" />);
    expect(screen.getByText('35202-*******-*')).toBeInTheDocument();
  });
});

describe('Feedback states', () => {
  it('explains an empty state and offers an action', () => {
    render(
      <EmptyState
        title="Nothing yet"
        description="Upload a file."
        action={<button>Upload</button>}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Nothing yet' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upload' })).toBeInTheDocument();
  });

  it('announces an error with its request id and retry', async () => {
    const onRetry = vi.fn();
    render(
      <ErrorState
        title="Decryption failed"
        message="Check the key."
        requestId="abc123"
        onRetry={onRetry}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Request ID: abc123');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('renders a skeleton that assistive technology ignores', () => {
    const { container } = render(<Skeleton className="h-4" />);
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
  });
});
