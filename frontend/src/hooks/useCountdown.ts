import { useEffect, useState } from 'react';

export interface Countdown {
  remainingMs: number;
  totalMs: number;
  expired: boolean;
  ratio: number;
}

export function useCountdown(target: string | null, startedAt?: string | null): Countdown {
  const [now, setNow] = useState(() => Date.now());
  const [anchor] = useState(() => startedAt ?? new Date().toISOString());

  useEffect(() => {
    if (!target) return undefined;
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [target]);

  if (!target) return { remainingMs: 0, totalMs: 0, expired: true, ratio: 0 };
  const end = new Date(target).getTime();
  const start = new Date(anchor).getTime();
  const totalMs = Math.max(end - start, 1);
  const remainingMs = Math.max(end - now, 0);
  return {
    remainingMs,
    totalMs,
    expired: remainingMs === 0,
    ratio: Math.min(remainingMs / totalMs, 1),
  };
}
