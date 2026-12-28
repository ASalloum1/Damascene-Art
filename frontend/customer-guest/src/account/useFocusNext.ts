import { useCallback, useEffect, useRef, type RefCallback } from 'react';

/**
 * Gives the focus to a control by its name, now or as soon as it is on the page and can take it: after a save or when a
 * form closes, that is a moment later. `place(name)` is the ref of that control.
 */
export function useFocusNext<Name extends string>() {
  const here = useRef(new Map<Name, HTMLElement>()), next = useRef<Name | null>(null);
  const go = useCallback(() => {
    const to = next.current === null ? undefined : here.current.get(next.current);
    to?.focus();
    if (to && document.activeElement === to) next.current = null;
  }, []);
  useEffect(go);
  const place = useCallback((name: Name): RefCallback<HTMLElement> => (element) => {
    if (element) here.current.set(name, element); else here.current.delete(name);
  }, []);
  const focus = useCallback((name: Name) => { next.current = name; go(); }, [go]);
  return { place, focus };
}
