// Three staff shells share the existing dashboard URLs. A plain URL keeps the baseline.
export const variants = ['a', 'b', 'c'];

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

export function previewRoutes(routes) {
  return staffVariant() ? [...routes, notifications] : routes;
}

export function previewUrl(path, variant = staffVariant()) {
  if (!variant) return path;
  const url = new URL(path, window.location.origin);
  url.searchParams.set('variant', variant);
  return url.pathname + url.search + url.hash;
}
