// The signed-in customer's wishlist as every screen sees it (#96): which products
// are saved, and the wishlist row that removes each one. The product cards on every
// list, the product page button and the wishlist page read this one state, so a
// product saved in one place shows as saved everywhere.
// - Loaded once per customer, when the first screen that needs it shows. The
//   wishlist page refreshes it with the rows it loads for itself.
// - Saves and removals made in this tab update it; another tab's show after a reload.
// - It belongs to one customer and resets when another signs in or the customer signs out.
import { useEffect, useSyncExternalStore } from 'react';
import { customerFetch } from '../api/customerAuth.js';
import { useApi } from '../context/apiContext.js';
import { useToast } from '../components/toastContext.js';
import { pageLanguage, readCustomerResponse } from '../utils/customerApi.js';

const notices = {
  ar: {
    login: 'سجّل الدخول لتحفظ المنتجات في المفضلة.',
    added: 'أُضيف المنتج إلى المفضلة.',
    removed: 'أُزيل المنتج من المفضلة.',
    addFailed: 'تعذّرت إضافة المنتج إلى المفضلة، حاول مرة أخرى.',
    removeFailed: 'تعذّرت إزالة المنتج من المفضلة، حاول مرة أخرى.',
    close: 'إغلاق الإشعار',
  },
  en: {
    login: 'Sign in to save products to your wishlist.',
    added: 'Added to wishlist.',
    removed: 'Removed from wishlist.',
    addFailed: 'Could not add the product to your wishlist. Try again.',
    removeFailed: 'Could not remove the product from your wishlist. Try again.',
    close: 'Close',
  },
};

const EMPTY = { owner: null, status: 'idle', rows: {}, busy: {} };
const JSON_HEADERS = { Accept: 'application/json' };

const listeners = new Set();
let snapshot = EMPTY;
// The list request on its way, if any.
let request = null;
// Counts the saves and removals made in this tab. A list read that started before one
// of them finished may answer with a list that is already out of date.
let changes = 0;

function update(next) {
  snapshot = { ...snapshot, ...next };
  for (const listener of listeners) listener();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => snapshot;

export function useWishlistState() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** { productId: wishlist row id } from GET /customers/wish-lists rows. */
function rowsByProduct(wishLists) {
  return Object.fromEntries(wishLists.map((row) => [row.products_id, row.id]));
}

function load(customerId, baseUrl) {
  const current = {};
  const changesAtStart = changes;
  request = current;
  update({ status: 'loading' });
  // A background read, like the cart count: it does not count as the customer's activity.
  customerFetch(`${baseUrl}/api/customers/wish-lists`, { headers: { ...JSON_HEADERS, 'X-Portal-Activity': 'passive' } })
    .then(async (response) => {
      if (!response.ok) throw new Error(`status ${response.status}`);
      const wishLists = (await response.json())?.data?.wish_lists;
      if (!Array.isArray(wishLists)) throw new Error('response without data.wish_lists');
      return rowsByProduct(wishLists);
    })
    .then((rows) => {
      if (request !== current || snapshot.owner !== customerId) return;
      request = null;
      if (changes !== changesAtStart) {
        load(customerId, baseUrl);
        return;
      }
      update({ status: 'ready', rows });
    })
    .catch((error) => {
      if (request !== current || snapshot.owner !== customerId) return;
      request = null;
      console.error('useWishlist.load: wishlist request failed', { customerId, message: error?.message });
      // The hearts still save; the next screen that needs the list asks again.
      update({ status: 'error' });
    });
}

/** Starts a clean state for this customer (null when signed out) and loads their wishlist once. */
export function syncWishlistCustomer(customerId, baseUrl) {
  if (snapshot.owner !== customerId) {
    request = null;
    update({ ...EMPTY, owner: customerId });
  }
  if (customerId == null || snapshot.status === 'loading' || snapshot.status === 'ready') return;
  load(customerId, baseUrl);
}

/** The count of saves and removals so far, for a list read to hand back to `replaceWishlist`. */
export function wishlistChanges() {
  return changes;
}

/**
 * The rows the wishlist page loaded are the customer's whole list, unless a save or
 * removal finished while they were on their way (`changesAtStart` no longer matches).
 * The state already holds that change then, and only a state without a list loads it again.
 */
export function replaceWishlist(customerId, wishLists, changesAtStart, baseUrl) {
  if (snapshot.owner !== customerId) update({ ...EMPTY, owner: customerId });
  if (changes !== changesAtStart) {
    if (customerId != null && snapshot.status !== 'ready' && snapshot.status !== 'loading') load(customerId, baseUrl);
    return;
  }
  request = null;
  update({ status: 'ready', rows: rowsByProduct(wishLists) });
}

function changeRow(owner, productId, rowId) {
  if (snapshot.owner !== owner) return;
  changes += 1;
  const rows = { ...snapshot.rows };
  if (rowId == null) delete rows[productId];
  else rows[productId] = rowId;
  update({ rows });
}

function setBusy(owner, productId, busy) {
  if (snapshot.owner !== owner) return;
  const next = { ...snapshot.busy };
  if (busy) next[productId] = true;
  else delete next[productId];
  update({ busy: next });
}

/**
 * Saves (`saved` true) or removes one product for the customer the state belongs to.
 * Throws when the server refuses, leaving the state as it was.
 */
export async function setWishlisted(baseUrl, productId, saved) {
  const owner = snapshot.owner;
  if (owner == null) throw new Error('no signed-in customer');
  if (snapshot.busy[productId]) return;
  setBusy(owner, productId, true);
  try {
    if (saved) {
      const response = await customerFetch(`${baseUrl}/api/customers/wish-lists`, {
        method: 'POST',
        headers: { ...JSON_HEADERS, 'Content-Type': 'application/json' },
        body: JSON.stringify({ product_id: productId }),
      });
      const rowId = (await readCustomerResponse(response))?.data?.wish_list?.id;
      if (rowId == null) throw new Error('response without data.wish_list.id');
      changeRow(owner, productId, rowId);
      return;
    }
    const rowId = snapshot.rows[productId];
    if (rowId == null) return;
    const response = await customerFetch(`${baseUrl}/api/customers/wish-lists/${rowId}`, {
      method: 'DELETE',
      headers: JSON_HEADERS,
    });
    // 404: the row is already gone (removed in another tab), so it is gone here too.
    if (!response.ok && response.status !== 404) await readCustomerResponse(response);
    changeRow(owner, productId, null);
  } finally {
    setBusy(owner, productId, false);
  }
}

/**
 * One product's place in the signed-in customer's wishlist, for the card heart and
 * the product page button: whether it is saved, whether it can change now, and the
 * toggle, which asks a visitor to sign in and reports each change in a toast.
 */
export function useWishlistToggle(productId) {
  const { baseUrl, session } = useApi();
  const { showToast } = useToast();
  const state = useWishlistState();
  const customerId = session.user?.id ?? null;

  useEffect(() => {
    syncWishlistCustomer(customerId, baseUrl);
  }, [customerId, baseUrl]);

  const mine = customerId != null && state.owner === customerId;
  const saved = mine && state.rows[productId] != null;
  const loading = customerId != null && (!mine || state.status === 'loading');
  const busy = mine && Boolean(state.busy[productId]);
  const loadFailed = mine && state.status === 'error';

  const toggle = async () => {
    const notify = (key, type) => {
      const lang = pageLanguage();
      const copy = notices[lang];
      showToast({ message: copy[key], type, lang, dismissLabel: copy.close });
    };
    if (customerId == null) {
      notify('login', 'info');
      return;
    }
    if (!mine || busy || productId == null) return;
    try {
      await setWishlisted(baseUrl, productId, !saved);
      if (snapshot.owner === customerId) notify(saved ? 'removed' : 'added', 'success');
    } catch (err) {
      if (err.status === 401) {
        notify('login', 'info');
        return;
      }
      console.error('useWishlistToggle: wishlist change failed', { productId, saving: !saved, status: err.status });
      notify(saved ? 'removeFailed' : 'addFailed', 'error');
    }
  };

  return { saved, busy, loading, toggle, loadFailed, retry: () => syncWishlistCustomer(customerId, baseUrl) };
}
