/**
 * Where the reader is on the page: the focused control and every scrolled box. Hiding the page drops
 * the focus, and in some browsers the scrolling too.
 */
export function rememberPlace() {
  const scrolled = [];
  for (const box of document.querySelectorAll('*')) {
    if (box.scrollTop || box.scrollLeft) scrolled.push([box, box.scrollTop, box.scrollLeft]);
  }
  return { focused: document.activeElement, scrolled };
}

/** Call once the page shows again: a hidden box can neither scroll nor take the focus. */
export function restorePlace({ focused, scrolled }) {
  for (const [box, top, left] of scrolled) box.scrollTo({ top, left, behavior: 'instant' });
  if (focused?.isConnected && focused !== document.body) focused.focus({ preventScroll: true });
}
