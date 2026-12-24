import { handleArrowKeys } from './arrowKeys.js';

/**
 * Keys of a radio group drawn with buttons: the arrows select the next or previous choice by
 * reading direction, Home and End the first and last one. Put it on the `role="radiogroup"`
 * element and give each radio `tabIndex={checked ? 0 : -1}`, so the group is one Tab stop; the
 * first one takes the 0 while none is checked. Native radio inputs need none of this.
 */
export const handleRadioKeys = (event) => handleArrowKeys(event, 'radio');

/** `tabIndex` of the radio at `index` in a group drawn from `items`: the chosen one, or the first while none is. */
export function radioTabIndex(items, selectedId, index) {
  const chosen = items.findIndex((item) => item.id === selectedId);
  return index === Math.max(chosen, 0) ? 0 : -1;
}
