// Marketing Scene Generator API client (store-manager dashboard).
//
// Implements the three locked endpoints from
// `docs/scene-generation-integration.md` §2.3 / §2.4 / §2.5:
//
//   GET  /api/staff/scene/themes
//   POST /api/staff/scene/marketing
//   POST /api/staff/scene/marketing/{id}/save
//
// Hard contract:
//   - Auth via the staff cookie session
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
//   - `serverMessage` (the server's text, for logs only)
// Its `message` is the shared status copy (#243); pages pick their own text
// with `sceneErrorMessage`.

import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { staffSession } from '../../../shared/browserStaffSession.mjs';

// ── Allowlists (integration §4) ───────────────────────────────────────
// Anything outside these lists is dropped before we hand data to React.
const GENERATE_ALLOW = ['id', 'image_url'];
const SAVE_ALLOW = ['ok'];
const ALLOWANCE_ALLOW = ['daily_limit', 'remaining', 'resets_at'];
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
  return {
    Accept: 'application/json',
    'ngrok-skip-browser-warning': 'true',
  };
}

function sceneRequest(path, init) {
  return staffSession.request(path, init);
}

async function throwForResponse(response) {
  const body = await parseBody(response);
  const errorCode =
    body && typeof body === 'object' ? body.error_code || null : null;
  const errors =
    body && typeof body === 'object' && body.errors ? body.errors : null;
  const error = new SceneApiError(apiErrorMessage({ status: response.status, body }), {
    status: response.status,
    errorCode,
    errors,
    body,
  });
  error.serverMessage =
    body && typeof body === 'object' && typeof body.message === 'string' ? body.message : '';
  throw error;
}

/**
 * GET /api/staff/scene/themes — bilingual theme list (integration §2.3).
 *
 * Returns: { themes: [{ id, name_en, name_ar }, ...] }
 */
export async function fetchSceneThemes({ signal } = {}) {
  const response = await sceneRequest('/api/staff/scene/themes', {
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
 * GET /api/staff/scene/allowance — how many paid pictures are left of the 24 hours. Costs nothing.
 *
 * Returns: { daily_limit, remaining, resets_at }
 */
export async function fetchSceneAllowance({ signal } = {}) {
  const response = await sceneRequest('/api/staff/scene/allowance', {
    method: 'GET',
    headers: defaultHeaders(),
    signal,
  });
  if (!response.ok) await throwForResponse(response);

  return pick(await parseBody(response), ALLOWANCE_ALLOW);
}

/**
 * POST /api/staff/scene/marketing — generate a marketing scene (integration §2.4).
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
  // Add windows draft a scene before the card exists (#131): no product id.
  if (productId != null) form.append('product_id', String(productId));

  // Note: no Content-Type — the browser sets the multipart boundary.
  const response = await sceneRequest('/api/staff/scene/marketing', {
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
 * POST /api/staff/scene/marketing/{id}/save — promote a scene into the product
 * gallery (integration §2.5). Idempotent. Body is empty.
 *
 * Returns: { ok: true } scrubbed against SAVE_ALLOW.
 */
export async function saveMarketingScene(id, { signal } = {}) {
  const response = await sceneRequest(
    `/api/staff/scene/marketing/${id}/save`,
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
