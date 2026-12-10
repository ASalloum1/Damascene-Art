// PROTOTYPE ONLY: stands in for GET /api/customers/store-feedback/pending,
// POST /api/customers/store-feedback and the orders' `store_review` field.
// Ratings live in memory for the page's lifetime; the "Not now" dismissal is the
// real behaviour (per order, in localStorage, no API call).
import { useSyncExternalStore } from 'react';

const DISMISS_PREFIX = 'damascene.storeFeedback.dismissed.v1.';
const listeners = new Set();
let snapshot = { rated: {}, dismissed: {}, promptOrderId: null };

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => snapshot;

export function useStoreFeedbackState() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function isDismissed(orderId) {
  if (snapshot.dismissed[orderId]) return true;
  try {
    return globalThis.localStorage?.getItem(`${DISMISS_PREFIX}${orderId}`) === '1';
  } catch {
    return false;
  }
}

export function dismissOrder(orderId) {
  try {
    globalThis.localStorage?.setItem(`${DISMISS_PREFIX}${orderId}`, '1');
  } catch {
    // Without storage the card stays hidden for this visit only.
  }
  snapshot = { ...snapshot, dismissed: { ...snapshot.dismissed, [orderId]: true } };
  emit();
}

export function resetDismissals() {
  try {
    const storage = globalThis.localStorage;
    for (let i = (storage?.length ?? 0) - 1; i >= 0; i -= 1) {
      const key = storage.key(i);
      if (key?.startsWith(DISMISS_PREFIX)) storage.removeItem(key);
    }
  } catch {
    // Nothing stored.
  }
  snapshot = { rated: {}, dismissed: {}, promptOrderId: null };
  emit();
}

// `acknowledged` stays false while the thank-you is still on screen.
// A new ?state= or ?variant= starts from a clean slate (dismissals included). A
// reload keeps the same key, so a "Not now" dismissal still survives it.
let lastScenarioKey = null;
export function resetOnScenarioChange(key) {
  if (lastScenarioKey !== null && lastScenarioKey !== key) resetDismissals();
  lastScenarioKey = key;
}

export function rateOrder(orderId, review, acknowledged = false) {
  snapshot = { ...snapshot, rated: { ...snapshot.rated, [orderId]: { ...review, acknowledged } } };
  emit();
}

export function acknowledgeRating(orderId) {
  const review = snapshot.rated[orderId];
  if (!review) return;
  snapshot = {
    ...snapshot,
    rated: { ...snapshot.rated, [orderId]: { ...review, acknowledged: true } },
    promptOrderId: snapshot.promptOrderId === orderId ? null : snapshot.promptOrderId,
  };
  emit();
}

// Variant C: a row action on «طلباتي» opens the floating prompt for that order.
export function openPrompt(orderId) {
  snapshot = { ...snapshot, promptOrderId: orderId };
  emit();
}

export function closePrompt() {
  snapshot = { ...snapshot, promptOrderId: null };
  emit();
}

// Stub for POST /api/customers/store-feedback.
export function sendStoreFeedback(orderId, { rating, text }) {
  return new Promise((resolve) => {
    window.setTimeout(() => {
      const review = { rating, text, status: 'pending', submitted_at: new Date().toISOString() };
      resolve(review);
    }, 1200);
  });
}
