// Three staff shells share the existing dashboard URLs. A plain URL keeps the baseline;
// ?variant=k shows the same baseline with the switcher, so the owner can compare it.
export const BASELINE = 'k';
export const variants = ['a', 'b', 'c', BASELINE];

export function staffVariant(search = window.location.search) {
  const value = new URLSearchParams(search).get('variant');
  return import.meta.env.DEV && variants.includes(value) ? value : null;
}

const notifications = {
  id: 'notifications',
  slug: 'notifications',
  roles: ['admin', 'store-manager', 'online-manager'],
  labels: { ar: 'كل الإشعارات', en: 'All notifications' },
};

/** The prototype shell to draw (a, b or c), or null for the baseline layout. */
export function prototypeShell(search) {
  const variant = staffVariant(search);
  return variant === BASELINE ? null : variant;
}

export function previewRoutes(routes) {
  return prototypeShell() ? [...routes, notifications] : routes;
}

export function previewUrl(path, variant = staffVariant()) {
  if (!variant) return path;
  const url = new URL(path, window.location.origin);
  url.searchParams.set('variant', variant);
  return url.pathname + url.search + url.hash;
}
