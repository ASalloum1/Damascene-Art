// Real reviews API client (talks to the Laravel backend).
//
// Mirrors the shape of `productImagesApi.js`: thin fetch wrapper, JSON
// envelope unwrap, custom `ApiError` so callers can switch on HTTP status.
// Currently exposes a single endpoint — `replyToReview` — used by the
// Reply-by-Email modal in ReviewsManagement.jsx.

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
 * Internal fetch helper. Uses the staff cookie session and asks for JSON.
 * Throws ApiError on non-2xx.
 */
async function request(path, opts = {}) {
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    ...(opts.headers || {}),
  };
  const init = { ...opts, headers };
  let response;
  try {
    response = await staffSession.request(path, init);
  } catch (error) {
    if (error?.name === 'AbortError' || opts.signal?.aborted) throw error;
    const failure = createApiError(0, null, {}, ApiError);
    failure.cause = error;
    throw failure;
  }

  const body = await parseBody(response);

  if (!response.ok) {
    // The page's copy (#243); the server's text stays on `serverMessage`.
    throw createApiError(response.status, body, {}, ApiError);
  }

  return body;
}

/**
 * Send an admin reply to a customer review. The backend dispatches an
 * email via SMTP (no row inserted into the DB — see backend requirements).
 *
 * @param {'customer'|'product'} source
 * @param {string|number} reviewId
 * @param {{ subject: string, message: string }} payload
 * @returns {Promise<object>}
 */
export async function replyToReview(source, reviewId, { subject, message }) {
  return request(`/api/admin/reviews/${source}/${reviewId}/reply`, {
    method: 'POST',
    body: JSON.stringify({ subject, message }),
  });
}
