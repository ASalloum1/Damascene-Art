const STEPS = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

/**
 * Moves inside one group of buttons from the keyboard, and presses the button it lands on: arrows
 * go the way they point (in Arabic the next one is on the left), Home and End to the two ends.
 *
 * @param {KeyboardEvent} event — from the element around the buttons
 * @param {'tab' | 'radio'} role — the buttons' role; a tab strip is one row, so it leaves ↑ and ↓ alone
 */
export function handleArrowKeys(event, role) {
  const current = event.target.closest(`[role="${role}"]`);
  if (!current || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
  const group = event.currentTarget;
  const items = [...group.querySelectorAll(`[role="${role}"]:not(:disabled)`)];
  const sideways = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
  const step = sideways || role === 'radio' ? STEPS[event.key] : undefined;
  let next;
  if (step) {
    const direction = sideways && getComputedStyle(group).direction === 'rtl' ? -1 : 1;
    next = items[(items.indexOf(current) + step * direction + items.length) % items.length];
  } else if (event.key === 'Home') next = items[0];
  else if (event.key === 'End') next = items.at(-1);
  else return;
  event.preventDefault();
  next.focus();
  next.click();
}
