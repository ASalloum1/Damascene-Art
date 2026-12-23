const STEPS = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

/**
 * Keys of a radio group drawn with buttons: the arrows select the next or previous choice by
 * reading direction, Home and End the first and last one. Put it on the `role="radiogroup"`
 * element and give each radio `tabIndex={checked ? 0 : -1}`, so the group is one Tab stop; the
 * first one takes the 0 while none is checked. Native radio inputs need none of this.
 */
export function handleRadioKeys(event) {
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

/** `tabIndex` of the radio at `index` in a group drawn from `items`: the chosen one, or the first while none is. */
export function radioTabIndex(items, selectedId, index) {
  const chosen = items.findIndex((item) => item.id === selectedId);
  return index === Math.max(chosen, 0) ? 0 : -1;
}
