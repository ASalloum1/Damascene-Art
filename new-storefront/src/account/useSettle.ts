import { useLayoutEffect, useRef } from 'react';
import { calm } from '../lib/near';

/** When something enters or leaves a list, the rest move to their new places instead of jumping there. `what` changes with the list. */
export function useSettle<T extends HTMLElement>(what: string) {
  const list = useRef<T>(null);
  const last = useRef({ width: 0, places: new Map<Element, { x: number; y: number }>() });
  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    const { width, places } = last.current, now: typeof places = new Map();
    for (const one of box.children as HTMLCollectionOf<HTMLElement>) {
      const to = { x: one.offsetLeft, y: one.offsetTop }, from = places.get(one);
      now.set(one, to);
      // After a change of the window's width, the old places mean nothing.
      if (!from || width !== box.clientWidth || (from.x === to.x && from.y === to.y) || calm()) continue;
      one.animate([{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
    last.current = { width: box.clientWidth, places: now };
  }, [what]);
  return list;
}
