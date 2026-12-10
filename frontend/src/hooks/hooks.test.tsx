import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useCopy } from '@/hooks/useCopy';
import { useCountdown } from '@/hooks/useCountdown';
import { useCompactLayout } from '@/hooks/useMediaQuery';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { setThemePreference, useTheme } from '@/hooks/useTheme';

function stubMatchMedia(matching: (query: string) => boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matching(query),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

afterEach(() => {
  vi.useRealTimers();
  setThemePreference('system');
});

describe('useTheme', () => {
  it('defaults to the system preference without touching the document', () => {
    const { result } = renderHook(() => useTheme());
    expect(result.current.preference).toBe('system');
    expect(result.current.resolved).toBe('light');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('persists an explicit choice and applies it to the document', () => {
    const { result } = renderHook(() => useTheme());
    act(() => {
      result.current.setPreference('dark');
    });
    expect(result.current.resolved).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem('pg-theme')).toBe('dark');
    act(() => {
      result.current.setPreference('system');
    });
    expect(window.localStorage.getItem('pg-theme')).toBeNull();
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('follows the operating system when set to system', () => {
    stubMatchMedia((query) => query.includes('dark'));
    const { result } = renderHook(() => useTheme());
    expect(result.current.resolved).toBe('dark');
  });

  it('keeps working when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useTheme());
    act(() => {
      result.current.setPreference('light');
    });
    expect(result.current.preference).toBe('light');
  });
});

describe('useCompactLayout', () => {
  it('follows the screen width as it changes and stops listening on unmount', () => {
    let matches = false;
    const listeners = new Set<() => void>();
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() {
        return matches;
      },
      media: query,
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    }));
    const { result, unmount } = renderHook(() => useCompactLayout());
    expect(result.current).toBe(false);
    act(() => {
      matches = true;
      listeners.forEach((listener) => {
        listener();
      });
    });
    expect(result.current).toBe(true);
    unmount();
    expect(listeners.size).toBe(0);
  });
});

describe('useReducedMotion', () => {
  it('reads the media query', () => {
    stubMatchMedia((query) => query.includes('reduce'));
    expect(renderHook(() => useReducedMotion()).result.current).toBe(true);
    stubMatchMedia(() => false);
    expect(renderHook(() => useReducedMotion()).result.current).toBe(false);
  });
});

describe('useCountdown', () => {
  it('counts down and reports expiry', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-01T09:00:00Z'));
    const { result } = renderHook(() =>
      useCountdown('2026-11-01T09:01:00Z', '2026-11-01T09:00:00Z'),
    );
    expect(result.current.remainingMs).toBe(60_000);
    expect(result.current.ratio).toBe(1);
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(result.current.remainingMs).toBe(30_000);
    expect(result.current.ratio).toBeCloseTo(0.5);
    act(() => {
      vi.advanceTimersByTime(40_000);
    });
    expect(result.current.expired).toBe(true);
    expect(result.current.remainingMs).toBe(0);
  });

  it('treats a missing target as expired', () => {
    expect(renderHook(() => useCountdown(null)).result.current.expired).toBe(true);
  });
});

describe('useCopy', () => {
  it('copies text and resets the flag', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { result } = renderHook(() => useCopy());
    await act(async () => {
      await result.current.copy('secret');
    });
    expect(writeText).toHaveBeenCalledWith('secret');
    expect(result.current.copied).toBe(true);
    act(() => {
      vi.advanceTimersByTime(2100);
    });
    expect(result.current.copied).toBe(false);
  });

  it('reports a failed copy', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    const { result } = renderHook(() => useCopy());
    let ok = true;
    await act(async () => {
      ok = await result.current.copy('x');
    });
    expect(ok).toBe(false);
    expect(result.current.copied).toBe(false);
  });
});
