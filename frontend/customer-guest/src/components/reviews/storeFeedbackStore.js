// State for the quick store rating after delivery (#96, element D, approved
// variant C). One floating prompt in the app shell and the rating action on each
// received order in «طلباتي» share it:
// - `pending`: the order GET /customers/store-feedback/pending suggests, loaded
//   once per signed-in customer (the newest received, unrated order of the last 30 days),
//   with the rating rules that came with it;
// - `prompt`: an order the customer opened from its row in «طلباتي», or from the email that
//   asks for its rating;
// - `emailLink`: this page load came from such an email (#382): 'open' until the customer closes
//   its window, then 'closed'. In both, the prompt no longer opens by itself for any order;
// - `rated`: ratings sent on this page load, so the rows update without a reload;
// - dismissals: «ليس الآن» on the prompt that opened by itself, per order, kept in
//   localStorage. No API call; the order stays rateable from «طلباتي».
// The state belongs to one customer and resets when another signs in.
import { useSyncExternalStore } from 'react';
import { fetchPendingStoreFeedback, submitStoreFeedback } from '../../api/reviewsApi.js';

const DISMISS_PREFIX = 'damascene.storeFeedback.dismissed.v1.';
const EMPTY = { owner: null, pending: { status: 'idle', order: null, rules: null }, prompt: null, emailLink: null, rated: {}, dismissed: {} };

const listeners = new Set();
let snapshot = EMPTY;

function update(next) {
  snapshot = { ...snapshot, ...next };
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

function storedDismissal(orderId) {
  try {
    return globalThis.localStorage?.getItem(`${DISMISS_PREFIX}${orderId}`) === '1';
  } catch {
    return false;
  }
}

/** Starts a clean state for this customer (null when signed out) and loads their pending order once. */
export function syncCustomer(customerId, baseUrl, buildRequestInit) {
  if (snapshot.owner !== customerId) update({ ...EMPTY, owner: customerId });
  if (customerId == null || snapshot.pending.status !== 'idle') return;
  update({ pending: { status: 'loading', order: null, rules: null } });
  fetchPendingStoreFeedback(baseUrl, buildRequestInit)
    .then(({ order, rules }) => {
      if (snapshot.owner === customerId) update({ pending: { status: 'ready', order, rules } });
    })
    .catch((error) => {
      // The prompt is an invitation: without it every page still works.
      console.error('syncCustomer: pending store feedback request failed', { status: error?.status });
      if (snapshot.owner === customerId) update({ pending: { status: 'error', order: null, rules: null } });
    });
}

/**
 * The order the floating prompt asks about, or null: an order opened from its row or from
 * an email first, then the pending order unless it was dismissed or already answered.
 * `opened` tells which: closing an opened prompt stores nothing.
 */
export function promptOrder(state) {
  if (state.prompt) return { order: state.prompt, opened: true };
  const order = state.pending.order;
  if (!order || state.emailLink || state.dismissed[order.id] || storedDismissal(order.id)) return null;
  if (state.rated[order.id]?.acknowledged) return null;
  return { order, opened: false };
}

export function dismissOrder(orderId) {
  try {
    globalThis.localStorage?.setItem(`${DISMISS_PREFIX}${orderId}`, '1');
  } catch {
    // Without storage the prompt stays closed for this page load only.
  }
  update({ dismissed: { ...snapshot.dismissed, [orderId]: true } });
}

const promptFor = ({ id, order_number, status, store_review }) => ({ id, order_number, status, store_review });

/** Opens the prompt for an order from «طلباتي», as the API sends it. */
export function openPrompt(order) {
  update({ prompt: promptFor(order) });
}

/** The page of an email's rating link: `order` is null while it loads, then its window opens. */
export function followEmailLink(order) {
  update({ emailLink: 'open', prompt: order ? { ...promptFor(order), fromEmail: true } : null });
}

export function closePrompt() {
  if (snapshot.prompt?.fromEmail) {
    // «ليس الآن» here also means: do not ask about this order by itself later.
    dismissOrder(snapshot.prompt.id);
    update({ emailLink: 'closed' });
  }
  update({ prompt: null });
}

/** Hides the thank-you for an order the customer just rated. */
export function acknowledgeRating(orderId) {
  const rated = snapshot.rated[orderId];
  if (rated) update({ rated: { ...snapshot.rated, [orderId]: { ...rated, acknowledged: true } } });
  if (snapshot.prompt?.id === orderId) closePrompt();
}

/** POST /customers/store-feedback. Resolves to the send result; see reviewsApi.js. */
export async function sendStoreFeedback(baseUrl, buildRequestInit, orderId, { rating, text }) {
  const result = await submitStoreFeedback(baseUrl, buildRequestInit, { orderId, rating, text });
  if (result.ok) {
    update({
      rated: {
        ...snapshot.rated,
        [orderId]: { rating: result.review?.rating ?? rating, status: result.review?.status ?? 'pending', acknowledged: false },
      },
    });
  }
  return result;
}
