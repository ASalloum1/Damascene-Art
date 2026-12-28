import type { MouseEvent } from 'react';

/** A button that removes itself hands the keyboard focus on. A mouse press (detail > 0) needs nothing. */
export function passFocus(event: MouseEvent, selector: string) {
  if (event.detail > 0) return;
  const area = event.currentTarget.closest('section');
  requestAnimationFrame(() => area?.querySelector<HTMLElement>(selector)?.focus());
}
