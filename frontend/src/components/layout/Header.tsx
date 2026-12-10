import { History, House, Lock, LockOpen } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';

import { Logo } from '@/components/brand/Logo';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { buttonStyles } from '@/components/ui/Button';
import { cn } from '@/lib/cn';

const LINKS = [
  { to: '/', label: 'Home', short: null, end: true, Icon: House },
  { to: '/protect', label: 'Protect & Encrypt', short: 'Protect', end: false, Icon: Lock },
  { to: '/decrypt', label: 'Decrypt', short: null, end: false, Icon: LockOpen },
  { to: '/history', label: 'History', short: null, end: false, Icon: History },
] as const;

const TAB_BAR =
  'rule border-x-0 border-b-0 border-ink sm:border-0 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-30 max-sm:grid max-sm:grid-cols-4 max-sm:gap-1 max-sm:bg-page max-sm:px-2 max-sm:pt-1.5 max-sm:pb-[calc(0.375rem+env(safe-area-inset-bottom))]';

const TAB =
  'max-sm:min-h-14 max-sm:flex-col max-sm:gap-1 max-sm:px-1 max-sm:text-xs max-sm:shadow-none max-sm:active:translate-x-0 max-sm:active:translate-y-0';

export interface HeaderProps {
  status?: ReactNode;
  actions?: ReactNode;
}

export function Header({ status, actions }: HeaderProps) {
  return (
    <header className="rule sticky top-0 z-30 border-x-0 border-t-0 border-ink bg-page pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex w-full max-w-[1200px] items-center gap-x-3 px-4 py-2 sm:flex-wrap sm:gap-x-5 sm:gap-y-1 sm:px-6 lg:px-8">
        <Link
          to="/"
          aria-label="PrivacyGuard home"
          className="inline-flex min-h-11 min-w-0 shrink items-center rounded-md"
        >
          <Logo className="h-8 max-w-full object-contain object-left sm:h-9" />
        </Link>
        <nav
          aria-label="Primary"
          className={cn(
            'gap-2 sm:order-last sm:grid sm:w-full sm:grid-cols-4 sm:pt-1 sm:pb-2 lg:order-none lg:flex lg:w-auto lg:flex-wrap',
            TAB_BAR,
          )}
        >
          {LINKS.map(({ to, label, short, end, Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                buttonStyles({
                  variant: isActive ? 'primary' : 'secondary',
                  className: cn(
                    'sm:px-4',
                    TAB,
                    isActive
                      ? 'translate-x-0.5 translate-y-0.5 shadow-pressed max-sm:translate-x-0 max-sm:translate-y-0'
                      : 'max-sm:border-transparent max-sm:bg-transparent',
                  ),
                })
              }
            >
              <Icon aria-hidden className="size-5 shrink-0 sm:size-4" strokeWidth={1.75} />
              {short && (
                <span aria-hidden className="lg:hidden">
                  {short}
                </span>
              )}
              <span className={cn(short && 'max-lg:sr-only')}>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
          {status}
          {actions}
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
