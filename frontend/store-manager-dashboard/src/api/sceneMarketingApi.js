// Marketing Scene Generator API client (store-manager dashboard).
//
// Implements the three locked endpoints from
// `docs/scene-generation-integration.md` §2.3 / §2.4 / §2.5:
//
//   GET  /api/scene/themes
//   POST /api/scene/marketing
//   POST /api/scene/marketing/{id}/save
//
// Hard contract:
//   - Auth via Bearer token from localStorage.getItem('token')
//   - Every request carries `Accept: application/json` and
//     `ngrok-skip-browser-warning: true`
//   - Multipart requests MUST NOT set Content-Type (the browser sets the
//     boundary). JSON requests are not used on this surface.
//   - Responses are scrubbed against an explicit allowlist before they reach
//     the page so privacy-restricted fields (cost_usd, tokens_*, model,
//     provider, prompt, budget_remaining, latency_ms, source_image_path,
//     generated_image_path) can never leak — see integration §4.
//
// Errors are surfaced to the page through a `SceneApiError` carrying:
//   - `status` (HTTP status integer)
//   - `errorCode` (string from the response body's `error_code`)
//   - `errors` (Laravel 422 field map, when present)
//   - `body` (raw parsed body, for debugging only — NEVER render directly)

import { apiBaseUrl, staffSessionPreview } from '../config/index.js';
import { staffSession } from '../../../shared/browserStaffSession.mjs';

// ── Allowlists (integration §4) ───────────────────────────────────────
// Anything outside these lists is dropped before we hand data to React.
const GENERATE_ALLOW = ['id', 'image_url'];
const SAVE_ALLOW = ['ok'];
const THEMES_ALLOW = ['themes'];
const THEME_ITEM_ALLOW = ['id', 'name_en', 'name_ar'];

export class SceneApiError extends Error {
  constructor(message, { status, errorCode, errors, body } = {}) {
    super(message);
    this.name = 'SceneApiError';
    this.status = status ?? 0;
    this.errorCode = errorCode || null;
    this.errors = errors || null;
    this.body = body ?? null;
  }
}

function getStoredToken() {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem('token');
  } catch {
    return null;
  }
}

function buildUrl(path) {
  return `${apiBaseUrl}${path.startsWith('/') ? '' : '/'}${path}`;
}

function pick(obj, allow) {
  if (!obj || typeof obj !== 'object') return {};
  const out = {};
  for (const key of allow) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      out[key] = obj[key];
    }
  }
  return out;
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

function defaultHeaders() {
  const headers = {
    Accept: 'application/json',
    'ngrok-skip-browser-warning': 'true',
  };
  const token = staffSessionPreview ? null : getStoredToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function sceneRequest(path, init) {
  if (staffSessionPreview) return staffSession.request(path.replace('/api/scene/', '/api/staff/scene/'), init);
  return fetch(buildUrl(path), init);
}

async function throwForResponse(response) {
  const body = await parseBody(response);
  const errorCode =
    body && typeof body === 'object' ? body.error_code || null : null;
  const errors =
    body && typeof body === 'object' && body.errors ? body.errors : null;
  const message =
    (body && typeof body === 'object' && body.message) ||
    `Request failed with status ${response.status}`;
  throw new SceneApiError(message, {
    status: response.status,
    errorCode,
    errors,
    body,
  });
}

/**
 * GET /api/scene/themes — bilingual theme list (integration §2.3).
 *
 * Returns: { themes: [{ id, name_en, name_ar }, ...] }
 */
export async function fetchSceneThemes({ signal } = {}) {
  const response = await sceneRequest('/api/scene/themes', {
    method: 'GET',
    headers: defaultHeaders(),
    signal,
  });
  if (!response.ok) await throwForResponse(response);

  const raw = await parseBody(response);
  const scrubbed = pick(raw, THEMES_ALLOW);
  const themes = Array.isArray(scrubbed.themes)
    ? scrubbed.themes.map((t) => pick(t, THEME_ITEM_ALLOW))
    : [];
  return { themes };
}

/**
 * POST /api/scene/marketing — generate a marketing scene (integration §2.4).
 *
 * Body is multipart/form-data with three parts:
 *   - image (File: jpeg/png/webp, ≤10 MB)
 *   - theme_id (string — one of the seven canonical ids)
 *   - product_id (integer)
 *
 * Returns: { id, image_url } scrubbed against GENERATE_ALLOW.
 */
export async function generateMarketingScene(
  { imageFile, themeId, productId },
  { signal } = {},
) {
  const form = new FormData();
  form.append('image', imageFile);
  form.append('theme_id', String(themeId));
  form.append('product_id', String(productId));

  // Note: no Content-Type — the browser sets the multipart boundary.
  const response = await sceneRequest('/api/scene/marketing', {
    method: 'POST',
    headers: defaultHeaders(),
    body: form,
    signal,
  });
  if (!response.ok) await throwForResponse(response);

  const raw = await parseBody(response);
  return pick(raw, GENERATE_ALLOW);
}

/**
 * POST /api/scene/marketing/{id}/save — promote a scene into the product
 * gallery (integration §2.5). Idempotent. Body is empty.
 *
 * Returns: { ok: true } scrubbed against SAVE_ALLOW.
 */
export async function saveMarketingScene(id, { signal } = {}) {
  const response = await sceneRequest(
    `/api/scene/marketing/${id}/save`,
    {
      method: 'POST',
      headers: defaultHeaders(),
      signal,
    },
  );
  if (!response.ok) await throwForResponse(response);

  const raw = await parseBody(response);
  return pick(raw, SAVE_ALLOW);
}
