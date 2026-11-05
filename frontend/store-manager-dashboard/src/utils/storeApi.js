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

const STORE_MANAGER_TYPE = 'store-manager';
const BASE = '/api/store-manager';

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
  return normalizeType(user) === STORE_MANAGER_TYPE;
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
export const storeApi = {
  profile: (token, signal) => apiFetch(`${BASE}/profile`, { token, signal }),
  dashboard: (token, signal) => apiFetch(`${BASE}/dashboard`, { token, signal }),
  products: (token, signal) => apiFetch(`${BASE}/products`, { token, signal }),
  orders: (token, signal) => apiFetch(`${BASE}/orders`, { token, signal }),
};
