// PROTOTYPE ONLY (#265, branch prototype/265-sales-receivables). Remove with the prototype.
//
// The design variant a screen shows (`?variant=A|B|C`) and a forced state for the
// owner to inspect (`?state=loading|empty|error`). No `variant` in the URL means A,
// the current page, unless this tab already chose a variant for the screen: the
// dashboard's own links drop the query (for example /orders to /orders/12), so the
// choice is remembered per screen for the tab and written back into the URL.
import { useEffect, useSyncExternalStore } from 'react';

const CHANGE_EVENT = 'prototype265:change';
const STORAGE_PREFIX = 'damascene.prototype265.variant.';
export const PROTOTYPE_STATES = ['loading', 'empty', 'error'];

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

/** The variant key ('A', 'B', ...) this screen shows now. */
export function usePrototypeVariant(screen, keys) {
  const search = useSyncExternalStore(subscribe, readSearch, serverSearch);
  const fromUrl = new URLSearchParams(search).get('variant')?.toUpperCase() ?? null;
  const remembered = fromUrl ? null : readRemembered(screen);
  const variant = keys.includes(fromUrl) ? fromUrl : keys.includes(remembered) ? remembered : keys[0];

  useEffect(() => {
    if (fromUrl && keys.includes(fromUrl)) rememberVariant(screen, fromUrl);
    else if (!fromUrl && variant !== keys[0]) setPrototypeParam('variant', variant);
  }, [fromUrl, keys, screen, variant]);

  return variant;
}

/** 'loading' | 'empty' | 'error' when the owner forces a state, otherwise null. */
export function usePrototypeState() {
  const search = useSyncExternalStore(subscribe, readSearch, serverSearch);
  const state = new URLSearchParams(search).get('state');
  return PROTOTYPE_STATES.includes(state) ? state : null;
}
