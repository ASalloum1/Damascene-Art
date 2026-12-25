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

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
