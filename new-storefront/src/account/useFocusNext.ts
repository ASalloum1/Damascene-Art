import { useCallback, useEffect, useRef, type RefObject } from 'react';

/** Gives the focus to something inside `box`, now or as soon as it is on the page and can take it: after a save, that is a moment later. */
export function useFocusNext(box: RefObject<HTMLElement | null>) {
  const next = useRef<string | null>(null);
  const go = useCallback(() => {
    const to = next.current && box.current?.querySelector<HTMLElement>(`${next.current}:not(:disabled)`);
    if (!to) return;
    next.current = null;
    to.focus();
  }, [box]);
  useEffect(go);
  return useCallback((what: string) => { next.current = what; go(); }, [go]);
}
