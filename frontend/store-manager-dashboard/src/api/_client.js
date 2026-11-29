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
 * }} [opts]
 */
export async function apiFetch(path, opts = {}) {
  const { method = 'GET', query, body, headers = {}, signal } = opts;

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

  const response = await staffSession.request(buildPath(path, query), init);
  const parsed = await parseBody(response);

  if (!response.ok) {
    const message =
      (parsed && typeof parsed === 'object' && parsed.message) ||
      `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status, parsed);
  }

  return unwrap(parsed);
}
