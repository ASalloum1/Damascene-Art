import { useCallback, useSyncExternalStore } from 'react';

/** True while the screen answers a media query. */
export function useMedia(query: string) {
  const listen = useCallback((changed: () => void) => {
    const all = matchMedia(query);
    all.addEventListener('change', changed);
    return () => all.removeEventListener('change', changed);
  }, [query]);
  return useSyncExternalStore(listen, () => matchMedia(query).matches);
}
