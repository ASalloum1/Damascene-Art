// PROTOTYPE ONLY (#96 review moderation). Reads `?variant=` and `?moderation-state=`
// in development builds and hands the host page an in-memory stand-in list.
// Without `?variant=` the host page renders exactly as before.

import { useEffect, useMemo, useSyncExternalStore } from 'react';

export const PROTOTYPE_VARIANTS = [
  { key: 'A', name: { ar: 'كل شيء على البطاقة', en: 'Everything on the card' } },
  { key: 'B', name: { ar: 'قائمة ولوحة مراجعة', en: 'Queue and review panel' } },
  { key: 'C', name: { ar: 'مسارات المهلة ونافذة مراجعة', en: 'Deadline lanes and review dialog' } },
];

const CHANGE_EVENT = 'review-moderation-prototype-change';

function subscribeToUrl(onChange) {
  window.addEventListener('popstate', onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

const readSearch = () => window.location.search;
const readServerSearch = () => '';

/** Updates one search parameter without a navigation, so the host app keeps its route. */
export function setPrototypeParam(name, value) {
  const url = new URL(window.location.href);
  if (value) url.searchParams.set(name, value);
  else url.searchParams.delete(name);
  window.history.replaceState(window.history.state, '', url);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** In-memory stand-in list, shared by the host page and the stand-in API. */
let reviewsSnapshot = null;
let loading = false;
const listeners = new Set();

export const prototypeStore = {
  get: () => reviewsSnapshot,
  set(update) {
    reviewsSnapshot = update(reviewsSnapshot ?? []);
    listeners.forEach((listener) => listener());
  },
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

const readServerReviews = () => null;

/**
 * @returns {null | {
 *   variant: 'A'|'B'|'C',
 *   state: string,
 *   reviews: object[],
 *   store: typeof prototypeStore,
 *   ready: boolean,
 * }}
 */
export function useReviewModerationPrototype() {
  const search = useSyncExternalStore(subscribeToUrl, readSearch, readServerSearch);
  const reviews = useSyncExternalStore(prototypeStore.subscribe, prototypeStore.get, readServerReviews);
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const requested = import.meta.env.DEV ? params.get('variant')?.toUpperCase() : null;
  const variant = PROTOTYPE_VARIANTS.some((v) => v.key === requested) ? requested : null;
  const state = params.get('moderation-state') || 'ok';
  const showSlots = params.get('slots') === '1';

  useEffect(() => {
    if (!variant || reviews || loading) return;
    loading = true;
    import('./reviewModerationPrototypeData.js').then(({ buildPrototypeReviews }) => {
      prototypeStore.set(() => buildPrototypeReviews());
    });
  }, [variant, reviews]);

  return useMemo(
    () => (variant ? { variant, state, showSlots, reviews: reviews ?? [], store: prototypeStore, ready: reviews !== null } : null),
    [variant, state, showSlots, reviews],
  );
}
