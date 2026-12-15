import { useGSAP } from '@gsap/react';
import gsap from 'gsap';

gsap.registerPlugin(useGSAP);

// Peel the printed rows away from the bottom edge of the label. Keep the
// actual controls in place until the exit finishes, without duplicating them.
export function useLabelExit(listRef) {
  const { contextSafe } = useGSAP({ scope: listRef });
  return contextSafe((card, remove) => {
    const list = card?.closest('ul');
    if (!card || !list) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      remove();
      return;
    }

    const rows = [card.firstElementChild, ...card.querySelectorAll('form > div:first-child > div'), card.querySelector('form > div:last-child')];
    const settle = contextSafe(() => {
      const tiles = Array.from(list.children).filter((tile) => !tile.contains(card));
      const before = tiles.map((tile) => tile.getBoundingClientRect());
      remove();
      const after = tiles.map((tile) => tile.getBoundingClientRect());
      tiles.forEach((tile, index) => {
        const x = before[index].x - after[index].x;
        const y = before[index].y - after[index].y;
        if (x || y) gsap.from(tile, { x, y, duration: 0.26, ease: 'power3.out', clearProps: 'transform' });
      });
    });

    gsap.timeline({ onComplete: settle })
      .to(rows.reverse(), { y: -10, opacity: 0, duration: 0.13, stagger: 0.032, ease: 'power2.in' })
      .to(card, { scaleY: 0, transformOrigin: 'center top', opacity: 0, duration: 0.32, ease: 'power3.inOut' }, 0.06);
  });
}
