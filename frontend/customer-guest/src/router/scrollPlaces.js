/**
 * Where the reader was on each page of this tab's history, so Back and Forward return there.
 * The browser tries this itself, but too early: the page has no content yet, so it stops where the
 * short page ends. A browser without the Navigation API keeps that attempt of its own.
 */
const places = new Map();

window.navigation?.addEventListener('currententrychange', ({ from }) => {
  places.set(from.key, window.scrollY);
});

const READER_MOVES = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
const LOADING_LIMIT_MS = 5000;

/**
 * Scrolls to where the reader left the page now open, and stays there while its content arrives.
 * Ends when the reader moves, or after LOADING_LIMIT_MS. Returns a function that ends it earlier.
 */
export function returnToPlace() {
  const top = places.get(window.navigation?.currentEntry?.key);
  if (top === undefined) return () => {};
  const scroll = () => window.scrollTo({ top, behavior: 'instant' });
  const growth = new ResizeObserver(scroll);
  const stop = () => {
    clearTimeout(limit);
    growth.disconnect();
    READER_MOVES.forEach((type) => window.removeEventListener(type, stop, true));
  };
  const limit = setTimeout(stop, LOADING_LIMIT_MS);
  READER_MOVES.forEach((type) => window.addEventListener(type, stop, { capture: true, passive: true }));
  scroll();
  growth.observe(document.documentElement);
  return stop;
}
