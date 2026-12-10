// PROTOTYPE ONLY (#244 special and wholesale requests). URL helpers shared by the
// staff panels and the storefront: read `?variant=` and the other prototype params,
// change them without leaving the page, and jump to another variant's page.
// Without `?variant=` every page that uses these helpers renders exactly as before.

import { useSyncExternalStore } from 'react';

const CHANGE_EVENT = 'special-requests-prototype-change';

function subscribe(onChange) {
  window.addEventListener('popstate', onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

const readSearch = () => window.location.search;
const readServerSearch = () => '';

/** The current `location.search`, re-read on history changes and prototype param changes. */
export function useLocationSearch() {
  return useSyncExternalStore(subscribe, readSearch, readServerSearch);
}

/** `A`, `B`, `C` (upper-cased) when `?variant=` names one of `keys` in a dev build, else null. */
export function readVariant(search, keys) {
  if (!import.meta.env.DEV) return null;
  const requested = new URLSearchParams(search).get('variant')?.toUpperCase();
  return keys.includes(requested) ? requested : null;
}

/**
 * Replaces search params in place. A popstate follows so the host app's router
 * re-reads the URL (the staff apps and the storefront all listen to it).
 * @param {Record<string, string | null | undefined>} updates empty value removes the param
 */
export function setPrototypeParams(updates) {
  const url = new URL(window.location.href);
  for (const [name, value] of Object.entries(updates)) {
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
  }
  window.history.replaceState(window.history.state, '', url);
  window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/**
 * Opens another variant. Same page: swap the params in place. Another page: a full
 * navigation, so each app's own router and guards decide what it shows.
 */
export function goToPrototypeHref(href) {
  const target = new URL(href, window.location.origin);
  if (target.pathname === window.location.pathname) {
    const updates = { variant: null, tab: null, request: null };
    for (const [name, value] of target.searchParams) updates[name] = value;
    setPrototypeParams(updates);
    return;
  }
  window.location.assign(target.toString());
}

/** Joins the app's Vite base (`/admin/`, `/store/`, `/`) with a slug and query. */
export function appHref(base, slug, query) {
  const root = base.endsWith('/') ? base : `${base}/`;
  const params = new URLSearchParams(query);
  return `${root}${slug}${params.size ? `?${params}` : ''}`;
}
