// Real product-images API client (talks to the Laravel backend).
//
// Every export returns a Promise and throws `ApiError` on non-2xx responses
// or when the server cannot be reached (`status` 0). The error's `message` is
// the page's own copy (#243), never the server's text, which stays on
// `serverMessage`; the gallery picks its field copy from `status` and `body`.
// Laravel-style envelopes ({ data: ... }) are unwrapped defensively so the
// caller always receives the inner payload.
//
// `upload(productId, files, options)` accepts an optional `onProgress`
// callback and `signal` (AbortSignal). When `onProgress` is provided the
// implementation switches to XMLHttpRequest so per-byte upload progress is
// available; otherwise it uses the plain `fetch` path.

import { apiBaseUrl } from '../config/index.js';
import { createApiError } from '../../../shared/apiErrorMessages.mjs';
import { staffSession } from '../../../shared/browserStaffSession.mjs';
import { createStaffUpload } from '../../../shared/staffUpload.mjs';

class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

function unwrap(payload) {
  if (payload && typeof payload === 'object' && 'data' in payload) {
    return payload.data;
  }
  return payload;
}

async function parseBody(response) {
  const ct = response.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  try {
    const text = await response.text();
    return text || null;
  } catch {
    return null;
  }
}

function connectionError(error, signal) {
  if (error?.name === 'AbortError' || signal?.aborted) return error;
  const failure = createApiError(0, null, {}, ApiError);
  failure.cause = error;
  return failure;
}

/**
 * Internal fetch helper. Uses the staff cookie session and asks for JSON.
 * Throws ApiError on non-2xx.
 *
 * @param {string} path
 * @param {RequestInit & { signal?: AbortSignal }} [opts]
 */
async function request(path, opts = {}) {
  const headers = {
    Accept: 'application/json',
    ...(opts.headers || {}),
  };
  // Don't override Content-Type when body is FormData — the browser must set
  // the multipart boundary itself.
  if (opts.body && !(opts.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const init = { ...opts, headers };
  let response;
  try {
    response = await staffSession.request(path, init);
  } catch (error) {
    throw connectionError(error, opts.signal);
  }

  const body = await parseBody(response);

  if (!response.ok) {
    throw createApiError(response.status, body, {}, ApiError);
  }

  return unwrap(body);
}

let staffImageUpload;

function getStaffImageUpload() {
  if (!staffImageUpload) {
    staffImageUpload = createStaffUpload({
      baseUrl: apiBaseUrl,
      origin: window.location.origin,
      cookie: () => document.cookie,
      fetcher: (...args) => fetch(...args),
      xhr: () => new XMLHttpRequest(),
      identity: () => {
        const state = staffSession.snapshot();
        return state.user ? { id: state.user.id, generation: state.generation } : null;
      },
    });
  }
  return staffImageUpload;
}

/**
 * Upload one or more images for a product.
 *
 * @param {number|string} productId
 * @param {File[]} files
 * @param {{
 *   onProgress?: (e: { loaded: number, total: number, percent: number }) => void,
 *   signal?: AbortSignal,
 * }} [options]
 * @returns {Promise<object[]>}  Array of ProductImage records
 */
export async function upload(productId, files, options = {}) {
  const { onProgress, signal } = options;

  const formData = new FormData();
  for (const file of files) {
    formData.append('images[]', file);
  }

  // Plain fetch path — used when the caller does not need per-byte progress.
  if (typeof onProgress !== 'function') {
    return request(`/api/admin/products/${productId}/images`, {
      method: 'POST',
      body: formData,
      signal,
    });
  }

  const upload = getStaffImageUpload();
  let response;
  try {
    response = await upload(`/api/admin/products/${productId}/images`, formData, onProgress, signal);
  } catch (error) {
    throw connectionError(error, signal);
  }
  if (response.status === 401) await staffSession.check();
  const parsed = await parseBody(response);
  if (!response.ok) throw createApiError(response.status, parsed, {}, ApiError);
  try { onProgress({ loaded: 1, total: 1, percent: 100 }); } catch { /* Consumer callback errors do not change upload results. */ }
  return unwrap(parsed);
}

export async function list(productId, options = {}) {
  return request(`/api/admin/products/${productId}/images`, { signal: options.signal });
}

/**
 * Update metadata fields on an existing image.
 *
 * @param {number|string} productId
 * @param {number|string} imageId
 * @param {Partial<{ image_role: string, sort_order: number, alt_text_ar: string|null, alt_text_en: string|null }>} fields
 */
export async function patch(productId, imageId, fields) {
  return request(`/api/admin/products/${productId}/images/${imageId}`, {
    method: 'PATCH',
    body: JSON.stringify(fields),
  });
}

/**
 * Delete an image. The backend may auto-promote another image to cover.
 *
 * @param {number|string} productId
 * @param {number|string} imageId
 * @param {number|string} [replacementImageId] the image that becomes primary when the primary is deleted
 */
export async function deleteImage(productId, imageId, replacementImageId) {
  return request(`/api/admin/products/${productId}/images/${imageId}`, {
    method: 'DELETE',
    body: replacementImageId ? JSON.stringify({ replacement_image_id: replacementImageId }) : undefined,
  });
}

/**
 * Reorder images. `order` is an array of `{ id, sort_order }` entries (or
 * just an array of ids in the new order — the server accepts either shape).
 *
 * @param {number|string} productId
 * @param {Array<number|string|{ id: number|string, sort_order: number }>} order
 */
export async function reorder(productId, order) {
  return request(`/api/admin/products/${productId}/images/reorder`, {
    method: 'POST',
    body: JSON.stringify({ order }),
  });
}

/**
 * Promote an image to cover. The previous cover is demoted server-side.
 *
 * @param {number|string} productId
 * @param {number|string} imageId
 */
export async function setCover(productId, imageId) {
  return request(`/api/admin/products/${productId}/images/${imageId}/primary`, {
    method: 'POST',
  });
}

export const setPrimary = setCover;
