import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';

import { Logo } from '@/components/brand/Logo';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { cn } from '@/lib/cn';

const LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/protect', label: 'Protect & Encrypt', end: false },
  { to: '/decrypt', label: 'Decrypt', end: false },
] as const;

export interface HeaderProps {
  status?: ReactNode;
}

export function Header({ status }: HeaderProps) {
  return (
    <header className="rule sticky top-0 z-30 border-x-0 border-t-0 border-ink bg-page">
      <div className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2 sm:px-6 lg:px-8">
        <Link
          to="/"
          aria-label="PrivacyGuard home"
          className="inline-flex min-h-11 items-center rounded-md"
        >
          <Logo />
        </Link>
        <nav aria-label="Primary" className="order-last flex w-full gap-1 sm:order-none sm:w-auto">
          {LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) =>
                cn(
                  'inline-flex min-h-11 items-center rounded-md border-b-[3px] px-3 text-[15px] font-semibold transition-colors duration-[120ms] hover:bg-sunken',
                  isActive ? 'border-brand' : 'border-transparent',
                )
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {status}
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
