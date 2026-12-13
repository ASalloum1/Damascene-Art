// Tiny fetch wrapper for store-manager API routes.
// All routes are scoped server-side by the staff cookie session — clients
// send NO store_id parameter for security reasons (spec §4 backend).
//
// Usage:
//   import { apiFetch, ApiError } from './_client.js';
//   const data = await apiFetch('/api/store-manager/reports/kpis', {
//     query: { from, to },
//     signal,
//   });
//
// A failure throws ApiError with `status` (0 when the server was not reached)
// and the parsed `body`. Its `message` is the page's own copy from
// `apiErrorMessages.mjs` (#243), never the server's text, which stays on
// `serverMessage` for logs; pass `errorMessages` (`byStatus`, `byField`,
// `byCode`, `fallback`) to name a call's own copy.

import { createApiError } from '../../../shared/apiErrorMessages.mjs';
import { staffSession } from '../../../shared/browserStaffSession.mjs';

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

function buildPath(path, query) {
  const url = new URL(path.startsWith('/') ? path : `/${path}`, window.location.origin);
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  return `${url.pathname}${url.search}`;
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

/**
 * apiFetch — JSON-aware fetch wrapper.
 *
 * @param {string} path
 * @param {{
 *   method?: string,
 *   query?: Record<string, string|number|boolean|null|undefined>,
 *   body?: any,
 *   headers?: Record<string, string>,
 *   signal?: AbortSignal,
 *   errorMessages?: { byStatus?: Record<number, string>, byField?: Record<string, string>, byCode?: Record<string, string>, fallback?: string },
 * }} [opts]
 */
export async function apiFetch(path, opts = {}) {
  const { method = 'GET', query, body, headers = {}, signal, errorMessages } = opts;

  const finalHeaders = {
    Accept: 'application/json',
    ...headers,
  };
  const init = {
    method,
    headers: finalHeaders,
    signal,
  };

  if (body !== undefined && body !== null) {
    if (body instanceof FormData) {
      init.body = body;
    } else {
      finalHeaders['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
  }

  let response;
  try {
    response = await staffSession.request(buildPath(path, query), init);
  } catch (error) {
    if (error?.name === 'AbortError' || signal?.aborted) throw error;
    const failure = createApiError(0, null, errorMessages, ApiError);
    failure.cause = error;
    throw failure;
  }
  const parsed = await parseBody(response);

  if (!response.ok) {
    throw createApiError(response.status, parsed, errorMessages, ApiError);
  }

  return unwrap(parsed);
}
