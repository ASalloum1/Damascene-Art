/** Acts once, the first time the element comes within `margin` of the screen or shows `share` of itself. Returns the way to stop waiting. */
export function whenSeen(node: Element, act: () => void, { margin = '0px', share = 0 } = {}) {
  const watch = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= share)) return;
    watch.disconnect();
    act();
  }, { rootMargin: margin, threshold: share });
  watch.observe(node);
  return () => watch.disconnect();
}

/**
 * Starts a heavy scene once, when the page comes near it. The scene under the first screen is near from the start, so
 * it also waits for the first scroll, or six seconds: the lift and the first turns of the mirror keep their frames.
 */
export function whenNear(node: Element, act: () => void, margin = '900px 0px') {
  let stop = () => {};
  const begin = () => { clearTimeout(opened); removeEventListener('scroll', begin); stop = whenSeen(node, act, { margin }); };
  const opened = setTimeout(begin, 6000);
  addEventListener('scroll', begin, { passive: true });
  return () => { clearTimeout(opened); removeEventListener('scroll', begin); stop(); };
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
