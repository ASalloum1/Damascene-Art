// PROTOTYPE ONLY (issue #96 review prototypes). The implementation session removes
// this file together with the switcher bar and the variants it did not choose.
//
// The prototype keeps its own query params (?variant=, ?state=, …) in the URL so a
// variant and state are shareable and survive a reload. The storefront router keeps
// unknown params in `routeQuery`, but replacing them through it would re-parse the
// route, so the prototype writes them with replaceState and notifies its own
// subscribers.
import { useSyncExternalStore } from 'react';

const EVENT = 'prototype:urlchange';

function subscribe(callback) {
  window.addEventListener(EVENT, callback);
  window.addEventListener('popstate', callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener('popstate', callback);
  };
}

const getSearch = () => window.location.search;

export function usePrototypeParam(name, fallback) {
  const search = useSyncExternalStore(subscribe, getSearch, getSearch);
  return new URLSearchParams(search).get(name) ?? fallback;
}

export function setPrototypeParams(updates) {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(updates)) {
    if (value === null || value === undefined || value === '') url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  window.dispatchEvent(new Event(EVENT));
}

// Keeps the prototype params when the bar links to another host page.
export function prototypeSearch(keys) {
  const current = new URLSearchParams(window.location.search);
  const next = new URLSearchParams();
  for (const key of keys) {
    const value = current.get(key);
    if (value) next.set(key, value);
  }
  const encoded = next.toString();
  return encoded ? `?${encoded}` : '';
}
