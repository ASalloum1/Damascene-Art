// Session helpers and store-manager API calls.
//
// Ported from the archived integration attempt (tag
// archive/frontend-panels-backend-api) and adapted to the current backend:
// routes live in backend/routes/StoreManager.php under /api/store-manager,
// every response is `{ message, data }`, and apiFetch unwraps `data`.
//
// The customer site owns login: it stores `token` and the serialized `user`
// (whose `type` is the actor, e.g. "store-manager") in localStorage, then
// sends store managers to /store/.

import { apiFetch } from '../api/_client.js';

const STORE_MANAGER_TYPES = new Set(['store-manager', 'online-manager']);
const BASE = '/api/store-manager';
const ONLINE_BASE = '/api/online-manager';

export function readStoredToken() {
  try {
    return window.localStorage.getItem('token') || '';
  } catch {
    return '';
  }
}

export function readStoredUser() {
  try {
    return JSON.parse(window.localStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
}

function normalizeType(user) {
  return String(user?.type || user?.actor_type || '').replace(/_/g, '-');
}

export function isStoreManager(user) {
  return STORE_MANAGER_TYPES.has(normalizeType(user));
}

export function isOnlineManager(user) {
  return normalizeType(user) === 'online-manager';
}

export function clearStoredSession() {
  try {
    window.localStorage.removeItem('token');
    window.localStorage.removeItem('user');
  } catch {
    // Storage unavailable: nothing to clear.
  }
}

// The customer site at "/" hosts the shared login.
export function redirectToLogin() {
  window.location.assign('/');
}

export function isAuthError(error) {
  return error?.status === 401 || error?.status === 403;
}

// ── Endpoints (all return the unwrapped `data` object) ──────────────
// GET /profile    → { profile: { id, full_name, email, role, store: { id, name } | null, ... } }
// GET /dashboard  → { summary, recent_orders, top_products, sales_last_7_days }
// GET /products   → { products: [{ id, name, price, stock, status, status_label, rating, store, category, ... }] }
// GET /orders     → { orders: [{ id, order_number, customer, email, products_count, amount, payment_method_label, status, date, items, ... }] }
//
// Writes (PortalController, BackofficeService). The server scopes every
// product and order to the manager's store, so no store_id is sent.
// POST   /products               { name, price, quantity } → 201 { product }
// PUT    /products/{id}          { name?, price?, quantity? } → { product }
// DELETE /products/{id}          → {}
// POST   /products/{id}/status   { status: 'active'|'hidden'|'out_of_stock' } → { product }
// POST   /orders/{id}/status     { status: 'cancelled'|... } → { order }
// Validation failures are 422 `{ message, errors: { field: [text] } }`; a
// store or category problem is 422 `{ message }` only.
export const storeApi = {
  profile: (token, signal) => apiFetch(`${BASE}/profile`, { token, signal }),
  dashboard: (token, signal) => apiFetch(`${BASE}/dashboard`, { token, signal }),
  products: (token, signal) => apiFetch(`${BASE}/products`, { token, signal }),
  productRequests: (token, signal) => apiFetch(`${BASE}/product-requests`, { token, signal }),
  submitProductRequest: (token, body) =>
    apiFetch(`${BASE}/product-requests`, { method: 'POST', body, token }),
  orders: (token, signal) => apiFetch(`${BASE}/orders`, { token, signal }),
  createProduct: (token, body) =>
    apiFetch(`${BASE}/products`, { method: 'POST', body, token }),
  updateProduct: (token, productId, body) =>
    apiFetch(`${BASE}/products/${productId}`, { method: 'PUT', body, token }),
  deleteProduct: (token, productId) =>
    apiFetch(`${BASE}/products/${productId}`, { method: 'DELETE', token }),
  updateProductStatus: (token, productId, status) =>
    apiFetch(`${BASE}/products/${productId}/status`, { method: 'POST', body: { status }, token }),
  updateOrderStatus: (token, orderId, status) =>
    apiFetch(`${BASE}/orders/${orderId}/status`, { method: 'POST', body: { status }, token }),
};

export const onlineManagerApi = {
  profile: (token, signal) => apiFetch(`${ONLINE_BASE}/profile`, { token, signal }),
  products: (token, signal) => apiFetch(`${ONLINE_BASE}/products`, { token, signal }),
  productRequests: (token, signal) => apiFetch(`${ONLINE_BASE}/product-requests`, { token, signal }),
  reviewProductRequest: (token, requestId, body) =>
    apiFetch(`${ONLINE_BASE}/product-requests/${requestId}/review`, { method: 'POST', body, token }),
  directAddProductRequest: (token, body) =>
    apiFetch(`${ONLINE_BASE}/product-requests/direct-add`, { method: 'POST', body, token }),
  updateSourceOrder: (token, storeIds) =>
    apiFetch(`${ONLINE_BASE}/sources/order`, {
      method: 'PUT',
      body: { store_ids: storeIds },
      token,
    }),
  updateSourceStatus: (token, storeId, enabled) =>
    apiFetch(`${ONLINE_BASE}/sources/${storeId}/status`, {
      method: 'PUT',
      body: { enabled },
      token,
    }),
  updateProductSource: (token, productId, storeId, visible) =>
    apiFetch(`${ONLINE_BASE}/products/${productId}/sources/${storeId}`, {
      method: 'PUT',
      body: { visible },
      token,
    }),
};

// Field messages from a 422 response, first message per field:
// { name: 'The name field is required.' }. Empty for any other error.
export function validationErrors(error) {
  if (error?.status !== 422) return {};
  const errors = error.body?.errors;
  if (!errors || typeof errors !== 'object') return {};
  return Object.fromEntries(
    Object.entries(errors).map(([field, messages]) => [
      field,
      Array.isArray(messages) ? messages[0] : String(messages),
    ]),
  );
}
