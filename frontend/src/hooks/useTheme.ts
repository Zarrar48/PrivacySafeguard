import { useSyncExternalStore } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'pg-theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';
const listeners = new Set<() => void>();

function readStored(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}

let preference: ThemePreference = readStored();

function applyToDocument(next: ThemePreference): void {
  const root = document.documentElement;
  if (next === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', next);
}

function systemPrefersDark(): boolean {
  return window.matchMedia(DARK_QUERY).matches;
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener('change', notify);
  return () => {
    listeners.delete(notify);
    query.removeEventListener('change', notify);
  };
}

export function setThemePreference(next: ThemePreference): void {
  preference = next;
  try {
    if (next === 'system') window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    preference = next;
  }
  applyToDocument(next);
  listeners.forEach((notify) => {
    notify();
  });
}

export function useTheme(): {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (next: ThemePreference) => void;
} {
  const current = useSyncExternalStore(subscribe, () => preference);
  const prefersDark = useSyncExternalStore(subscribe, systemPrefersDark);
  const resolved: ResolvedTheme = current === 'system' ? (prefersDark ? 'dark' : 'light') : current;
  return { preference: current, resolved, setPreference: setThemePreference };
}
