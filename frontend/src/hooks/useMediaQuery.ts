import { useCallback, useSyncExternalStore } from 'react';

export const COMPACT_QUERY = '(width < 64rem)';

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', notify);
      return () => {
        list.removeEventListener('change', notify);
      };
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export function useCompactLayout(): boolean {
  return useMediaQuery(COMPACT_QUERY);
}
