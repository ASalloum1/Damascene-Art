// PROTOTYPE ONLY (#250, branch prototype/250-customer-account). Remove with the prototype.
//
// The design variant a screen shows (`?variant=A|B|C`) and a forced state for the
// owner to inspect (`?state=loading|empty|error`). No `variant` in the URL means A,
// the current page, unless this tab already chose a variant for the screen: the
// storefront's own links drop the query (for example /orders to /orders/12), so the
// choice is remembered per screen for the tab and written back into the URL.
import { useEffect, useSyncExternalStore } from 'react';

const CHANGE_EVENT = 'prototype250:change';
const STORAGE_PREFIX = 'damascene.prototype250.variant.';
export const PROTOTYPE_STATES = ['loading', 'empty', 'error'];
// #252 adds the AI screens' states: a slow answer, the service unavailable (503) and the usage limit (429).
export const ALL_PROTOTYPE_STATES = ['loading', 'slow', 'empty', 'error', 'unavailable', 'limit'];

function subscribe(listener) {
  window.addEventListener('popstate', listener);
  window.addEventListener(CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener('popstate', listener);
    window.removeEventListener(CHANGE_EVENT, listener);
  };
}

const readSearch = () => window.location.search;
const serverSearch = () => '';

function readRemembered(screen) {
  try {
    return window.sessionStorage.getItem(STORAGE_PREFIX + screen);
  } catch {
    return null;
  }
}

/** Remembers a screen's variant for this tab, e.g. before a link that drops the query. */
export function rememberVariant(screen, key) {
  try {
    window.sessionStorage.setItem(STORAGE_PREFIX + screen, key);
  } catch {
    // The URL still carries the choice when storage is unavailable.
  }
}

/** Sets or clears one prototype query parameter without a new history entry. */
export function setPrototypeParam(name, value) {
  const url = new URL(window.location.href);
  if (value == null || value === '') url.searchParams.delete(name);
  else url.searchParams.set(name, value);
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/**
 * The variant key ('A', 'B', ...) this screen shows now. With `readUrl: false` (#252: the
 * chatbot drawer on a page that has its own variants) the screen keeps its remembered
 * choice and leaves `?variant=` to the page.
 */
export function usePrototypeVariant(screen, keys, { readUrl = true } = {}) {
  const search = useSyncExternalStore(subscribe, readSearch, serverSearch);
  const fromUrl = readUrl ? new URLSearchParams(search).get('variant')?.toUpperCase() ?? null : null;
  const remembered = fromUrl ? null : readRemembered(screen);
  const variant = keys.includes(fromUrl) ? fromUrl : keys.includes(remembered) ? remembered : keys[0];

  useEffect(() => {
    if (fromUrl && keys.includes(fromUrl)) rememberVariant(screen, fromUrl);
    else if (readUrl && !fromUrl && variant !== keys[0]) setPrototypeParam('variant', variant);
  }, [fromUrl, keys, readUrl, screen, variant]);

  return variant;
}

/** One of `allowed` when the owner forces a state, otherwise null. */
export function usePrototypeState(allowed = PROTOTYPE_STATES, { readUrl = true } = {}) {
  const search = useSyncExternalStore(subscribe, readSearch, serverSearch);
  if (!readUrl) return null;
  const state = new URLSearchParams(search).get('state');
  return allowed.includes(state) ? state : null;
}
