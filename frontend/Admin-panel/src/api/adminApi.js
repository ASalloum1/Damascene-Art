// Admin API client (talks to the Laravel backend).
//
// Ported from the `archive/frontend-panels-backend-api` tag and checked
// against backend/routes/Api.php and backend/routes/Admin.php. Only the
// routes the panel calls today are listed; later pages add theirs here.
//
// Every backend response is `{ message, data }`. `request` returns `data`
// and throws ApiError (with `status` and the parsed `body`) on non-2xx or
// when the server cannot be reached (`status` 0).
//
// Session handling: a 401 from an admin route means the stored token is no
// longer valid, so the session is cleared. A 403 means the token belongs to
// a non-admin account. Both raise SESSION_EXPIRED_EVENT so AdminProvider
// sends the user back to the login screen.

import { apiBaseUrl } from '../config/index.js';
import {
  SESSION_EXPIRED_EVENT,
  clearStoredSession,
  readStoredToken,
} from '../utils/session.js';

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export const ENDPOINTS = {
  login: '/api/login',
  profile: '/api/admin/profile',
  dashboard: '/api/admin/dashboard',
  analytics: '/api/admin/analytics',
  stores: '/api/admin/stores',
  products: '/api/admin/products',
  product: (productId) => `/api/admin/products/${productId}`,
  productStatus: (productId) => `/api/admin/products/${productId}/status`,
  // The only category listing the backend has. It is public and returns
  // every category with its `store_id`; admin category routes (FR-012) do
  // not exist yet.
  categories: '/api/customers/categories',
};

function buildUrl(path) {
  return `${apiBaseUrl}${path.startsWith('/') ? '' : '/'}${path}`;
}

async function parseBody(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: object, signal?: AbortSignal, auth?: boolean }} [options]
 *   `auth: false` skips the bearer token and the session-expiry handling
 *   (used by login).
 */
async function request(path, { method = 'GET', body, signal, auth = true } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const token = auth ? readStoredToken() : '';
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(buildUrl(path), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError('Network request failed', 0, null);
  }

  const payload = await parseBody(response);

  if (!response.ok) {
    if (auth && (response.status === 401 || response.status === 403)) {
      if (response.status === 401) clearStoredSession();
      window.dispatchEvent(
        new CustomEvent(SESSION_EXPIRED_EVENT, {
          detail: { reason: response.status === 401 ? 'expired' : 'forbidden' },
        }),
      );
    }
    throw new ApiError(
      payload?.message || `Request failed with status ${response.status}`,
      response.status,
      payload,
    );
  }

  return payload?.data ?? null;
}

/**
 * Arabic message for an error thrown by `request`. Backend messages are in
 * English, so the panel shows its own text and keeps the server's in logs.
 */
export function describeApiError(error, fallback = 'حدث خطأ غير متوقع، حاول مرة أخرى') {
  if (!(error instanceof ApiError)) return fallback;
  if (error.status === 0) return 'تعذّر الاتصال بالخادم، تأكد من أنه يعمل ثم أعد المحاولة';
  if (error.status === 401) return 'انتهت الجلسة، سجّل الدخول من جديد';
  if (error.status === 403) return 'هذا الحساب لا يملك صلاحية لوحة الإدارة';
  if (error.status === 404) return 'العنصر المطلوب غير موجود، ربما حُذف للتو';
  if (error.status === 422) {
    const errors = error.body?.errors;
    if (errors && typeof errors === 'object' && Object.keys(errors).length > 0) {
      return 'بعض الحقول غير صالحة، راجعها ثم أعد المحاولة';
    }
    return fallback;
  }
  return fallback;
}

// ── Auth ───────────────────────────────────────────────────────────────

/** POST /api/login → { token, token_type, user } */
export function login(email, password) {
  return request(ENDPOINTS.login, {
    method: 'POST',
    body: { email, password },
    auth: false,
  });
}

/** GET /api/admin/profile → { profile } */
export function fetchProfile(options) {
  return request(ENDPOINTS.profile, options);
}

// ── Dashboard ──────────────────────────────────────────────────────────

/** GET /api/admin/dashboard → { summary, recent_orders, top_products, sales_last_7_days } */
export function fetchDashboard(options) {
  return request(ENDPOINTS.dashboard, options);
}

/** GET /api/admin/analytics → { monthly_revenue, orders_by_status, top_products, recent_activities } */
export function fetchAnalytics(options) {
  return request(ENDPOINTS.analytics, options);
}

// ── Products ───────────────────────────────────────────────────────────

/** GET /api/admin/products → { products } */
export function fetchProducts(options) {
  return request(ENDPOINTS.products, options);
}

/** POST /api/admin/products → { product } */
export function createProduct(fields) {
  return request(ENDPOINTS.products, { method: 'POST', body: fields });
}

/** PUT /api/admin/products/{id} → { product } */
export function updateProduct(productId, fields) {
  return request(ENDPOINTS.product(productId), { method: 'PUT', body: fields });
}

/** DELETE /api/admin/products/{id} → [] */
export function deleteProduct(productId) {
  return request(ENDPOINTS.product(productId), { method: 'DELETE' });
}

/** POST /api/admin/products/{id}/status → { product } */
export function updateProductStatus(productId, status) {
  return request(ENDPOINTS.productStatus(productId), {
    method: 'POST',
    body: { status },
  });
}

/** GET /api/admin/stores → { stores } */
export function fetchStores(options) {
  return request(ENDPOINTS.stores, options);
}

/** GET /api/customers/categories → { categories } (public route) */
export function fetchCategories(options) {
  return request(ENDPOINTS.categories, { ...options, auth: false });
}
