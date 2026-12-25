import { useEffect, useRef } from 'react';

const ROW = 4;

/**
 * Cards of different heights close up under each other, and stay in their order for the keyboard and a screen reader:
 * the list is a grid of thin rows, and each card takes as many of them as it is tall. Without this the list still
 * reads well: the class `stacked`, which makes the thin rows, comes from here.
 */
export function useStack<T extends HTMLElement>() {
  const list = useRef<T>(null);
  useEffect(() => {
    const box = list.current;
    if (!box) return;
    const fit = () => {
      const gap = parseFloat(getComputedStyle(box).columnGap) || 0;
      for (const card of box.children as HTMLCollectionOf<HTMLElement>) card.style.gridRowEnd = `span ${Math.ceil((card.offsetHeight + gap) / ROW)}`;
    };
    const watch = new ResizeObserver(fit);
    const follow = () => { watch.disconnect(); for (const card of box.children) watch.observe(card); fit(); };
    const added = new MutationObserver(follow);
    box.classList.add('stacked');
    follow();
    added.observe(box, { childList: true });
    return () => { watch.disconnect(); added.disconnect(); };
  }, []);
  return list;
}
