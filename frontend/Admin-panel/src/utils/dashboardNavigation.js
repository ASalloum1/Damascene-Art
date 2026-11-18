export function focusDashboardRecord(elementId) {
  if (!elementId) return;
  const element = document.getElementById(elementId);
  if (!element) return;
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  element.scrollIntoView({ block: 'center', behavior });
  element.focus({ preventScroll: true });
}
