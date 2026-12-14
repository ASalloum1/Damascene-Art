// Only the approved timeline opts into the development preview.
export function isStaffPreview() {
  return import.meta.env.DEV && new URLSearchParams(window.location.search).get('variant') === 'a';
}

const notifications = {
  id: 'notifications',
  slug: 'notifications',
  roles: ['admin', 'store-manager', 'online-manager'],
  labels: { ar: 'الإشعارات', en: 'Notifications' },
};

export function previewRoutes(routes) {
  return isStaffPreview() ? [...routes, notifications] : routes;
}

export function previewUrl(path) {
  if (!isStaffPreview()) return path;
  const url = new URL(path, window.location.origin);
  url.searchParams.set('variant', 'a');
  return url.pathname + url.search + url.hash;
}
