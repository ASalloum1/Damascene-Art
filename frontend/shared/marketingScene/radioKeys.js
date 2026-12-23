const STEPS = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -1, ArrowRight: 1 };

/** Keyboard of a group of `role="radio"` buttons: arrows by reading direction, Home and End. The choice follows the focus. */
export function moveRadio(event) {
  const radio = event.target.closest('[role="radio"]');
  if (!radio || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
  const group = event.currentTarget;
  const radios = [...group.querySelectorAll('[role="radio"]:not(:disabled)')];
  const sideways = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
  const step = STEPS[event.key] * (sideways && getComputedStyle(group).direction === 'rtl' ? -1 : 1);
  let next;
  if (step) next = radios[(radios.indexOf(radio) + step + radios.length) % radios.length];
  else if (event.key === 'Home') next = radios[0];
  else if (event.key === 'End') next = radios.at(-1);
  else return;
  event.preventDefault();
  next.focus();
  next.click();
}

/** One Tab stop for the group: the chosen radio, or the first one while nothing is chosen. */
export function radioTabIndex(items, selectedId, index) {
  const chosen = items.findIndex((item) => item.id === selectedId);
  return index === Math.max(chosen, 0) ? 0 : -1;
}
