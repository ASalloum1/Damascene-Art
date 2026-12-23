// Scene Editor — customer-side API helpers.
//
// Implements §2.1 and §2.2 of `docs/scene-generation-integration.md`. Every
// string in this file that crosses the wire is intentionally verbatim from
// that contract — DO NOT rename, casing-shift, or "tidy" any of them
// without also updating the integration doc. Drift between this file and
// the doc is the single biggest source of integration breakage on this
// surface; review every endpoint string and FormData key against the
// integration doc before changing.
//
// Endpoints implemented here:
//   POST {API_BASE}/api/scene/customer-edit
//   POST {API_BASE}/api/scene/customer-edit/{id}/used-in-order
//   GET  {API_BASE}/api/customers/scene/customer-edits   («توليداتي السابقة», docs/api.md)
//
// The 200 envelope on `/customer-edit` is two fields exactly: `id` and
// `image_url`. Anything else the backend leaks through is allowlist-scrubbed
// at the call site (see SceneEditorPage). Privacy hard rule (D8) lives in
// §4 of the integration doc.

import { API_CONFIG } from '../config/api.config.js';
import { customerFetch } from './customerAuth.js';

// ─── Headers ────────────────────────────────────────────────────────────
//
// Every request to the scene surface needs these three. We deliberately
// do NOT set `Content-Type` for multipart — the browser must pick the
// boundary itself, and any explicit value (even `multipart/form-data`)
// breaks the upload.
function buildAuthHeaders() {
  return {
    Accept: 'application/json',
    'ngrok-skip-browser-warning': 'true',
  };
}

// ─── Image validation (client-side, defensive) ──────────────────────────
//
// The server enforces these limits as the source of truth (10 MB / jpeg /
// png / webp); this is a UX fast-path so the user does not have to wait
// for a 413 round-trip. Both checks are cheap: type comes from File.type,
// size from File.size. If either check returns a problem string, callers
// should display it as a field-level error and refuse to call the API.

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB — must match backend limit
const DEFAULT_IMAGE_MESSAGES = {
  imageRequired: 'يرجى اختيار صورة',
  imageType: 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP',
  imageSize: 'حجم الصورة يتجاوز 10 ميغابايت',
};

/**
 * Validate a candidate image File / Blob. Returns `null` when valid, or an
 * error string the caller can render directly (Arabic unless `messages` is given).
 *
 * @param {File|Blob|null|undefined} file
 * @param {{ imageRequired: string, imageType: string, imageSize: string }} [messages]
 * @returns {string|null}
 */
export function validateImage(file, messages = DEFAULT_IMAGE_MESSAGES) {
  if (!file) return messages.imageRequired;
  const type = file.type || '';
  if (!ALLOWED_MIME_TYPES.includes(type)) {
    return messages.imageType;
  }
  if (typeof file.size === 'number' && file.size > MAX_IMAGE_BYTES) {
    return messages.imageSize;
  }
  return null;
}

// ─── POST /api/scene/customer-edit ──────────────────────────────────────
//
// Multipart with exactly four fields:
//   image              File   (required)
//   prompt             string (1..1000)
//   source_type        string ('upload' | 'catalog')
//   source_product_id  int    (required iff source_type === 'catalog')
//
// Returns the raw JSON envelope as `{ id, image_url, ...maybe_extras }`.
// The caller is responsible for the allowlist scrub (so the privacy
// guarantee shows up at the boundary that actually persists / renders).

/**
 * @param {{
 *   image: File|Blob,
 *   prompt: string,
 *   sourceType: 'upload'|'catalog',
 *   sourceProductId?: number|null,
 *   signal?: AbortSignal,
 * }} args
 * @returns {Promise<object>} JSON envelope from the server.
 */
export async function generateCustomerEdit({
  image,
  prompt,
  sourceType,
  sourceProductId,
  signal,
} = {}) {
  if (!image) throw new Error('image is required');
  if (typeof prompt !== 'string' || prompt.length < 1 || prompt.length > 1000) {
    throw new Error('prompt must be 1..1000 characters');
  }
  if (sourceType !== 'upload' && sourceType !== 'catalog') {
    throw new Error("source_type must be 'upload' or 'catalog'");
  }
  if (sourceType === 'catalog' && (sourceProductId == null || Number.isNaN(Number(sourceProductId)))) {
    throw new Error('source_product_id is required when source_type=catalog');
  }

  const form = new FormData();
  form.append('image', image);
  form.append('prompt', prompt);
  form.append('source_type', sourceType);
  if (sourceType === 'catalog' && sourceProductId != null) {
    form.append('source_product_id', String(sourceProductId));
  }

  const url = `${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.sceneCustomerEdit}`;
  const res = await customerFetch(url, {
    method: 'POST',
    headers: buildAuthHeaders(), // NOTE: NO Content-Type — browser sets boundary
    body: form,
    signal,
  });

  if (!res.ok) {
    let payload = null;
    try {
      payload = await res.json();
    } catch {
      // ignore — non-JSON error body
    }
    const err = new Error(payload?.error_code || `http_${res.status}`);
    err.status = res.status;
    err.errorCode = payload?.error_code || null;
    err.message_text = payload?.message || null;
    err.errors = payload?.errors || null;
    throw err;
  }

  return await res.json();
}

// ─── POST /api/scene/customer-edit/{id}/used-in-order ───────────────────
//
// Idempotent flip. Empty body (no JSON, no multipart). Spec §2.2: re-calls
// flip an already-true value to true and return `{ ok: true }` again. The
// SceneEditor calls this fire-and-forget on the "Use for Custom Order"
// path; it must NOT block navigation. This standalone helper is here so
// other call sites (e.g. retries from a debug surface) can use it cleanly.

/**
 * @param {number|string} id
 * @returns {Promise<{ok: true}>}
 */
export async function markCustomerEditUsedInOrder(id) {
  if (id == null) throw new Error('id is required');
  const url = `${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.sceneCustomerEditUsedInOrder(id)}`;
  const res = await customerFetch(url, {
    method: 'POST',
    headers: buildAuthHeaders(),
    // empty body — endpoint takes only the path id
  });
  if (!res.ok) {
    const err = new Error(`http_${res.status}`);
    err.status = res.status;
    throw err;
  }
  return await res.json(); // { ok: true }
}

// ─── GET /api/customers/scene/customer-edits ────────────────────────────
//
// «توليداتي السابقة»: the customer's latest saved edits (the server sends at
// most 3), newest first, as `{ edits: [{ id, image_url, prompt }] }`. An edit
// the page left mid-generation is here once the server has saved it. The
// caller scrubs each item to its allowlist, as for `/customer-edit`.

/**
 * @param {{ signal?: AbortSignal }} [args]
 * @returns {Promise<object[]>} the `edits` array.
 */
export async function listRecentCustomerEdits({ signal } = {}) {
  const url = `${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.sceneCustomerEdits}`;
  const res = await customerFetch(url, { headers: buildAuthHeaders(), signal });
  if (!res.ok) {
    const err = new Error(`http_${res.status}`);
    err.status = res.status;
    throw err;
  }
  const payload = await res.json();
  return Array.isArray(payload?.edits) ? payload.edits : [];
}

export default {
  generateCustomerEdit,
  listRecentCustomerEdits,
  markCustomerEditUsedInOrder,
  validateImage,
};
