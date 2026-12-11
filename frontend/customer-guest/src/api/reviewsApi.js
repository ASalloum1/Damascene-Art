// The signed-in customer's reviews (backend/routes/Customers.php, docs/api.md
// «Customer reviews», ADR 0031):
//   GET  /api/customers/products/{product}/reviews/mine -> data.eligible, data.review, data.rules
//   POST /api/customers/products/{product}/reviews      -> 201 first review, 200 an edit
//   GET  /api/customers/store-feedback/pending          -> data.order | null, data.rules
//   POST /api/customers/store-feedback                  -> 201 data.review
//   GET  /api/customers/reviews/mine                    -> data.product_reviews, data.store_reviews, data.rules
// `rules` holds the text limits and the moderation periods (product_text_max,
// store_text_max, decision_hours, auto_publish_days); the screens keep no copy.
// The public product reviews and the home highlights are in catalogApi.js.
import { customerFetch } from './customerAuth.js';
import { readJson } from '../utils/customerApi.js';

async function getData(baseUrl, buildRequestInit, path, signal, label) {
  const response = await customerFetch(`${baseUrl}${path}`, buildRequestInit({ method: 'GET', signal }));
  const body = await readJson(response);
  if (!response.ok) {
    const error = new Error(`${label}: HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return body?.data ?? {};
}

// The review screens read their limits from `rules` only, so a response without them fails.
function requireRules(data, label) {
  if (!data.rules) throw new Error(`${label}: the response came without its rules`);
  return data.rules;
}

/**
 * Sends a review or a store rating. Resolves, never rejects for an HTTP error:
 * { ok, status, review, fieldErrors }, where fieldErrors lists the fields a 422 named.
 * A network failure still rejects.
 */
async function send(baseUrl, buildRequestInit, path, payload) {
  const response = await customerFetch(
    `${baseUrl}${path}`,
    buildRequestInit({ method: 'POST', body: JSON.stringify(payload) }),
  );
  const body = await readJson(response);
  return {
    ok: response.ok,
    status: response.status,
    review: body?.data?.review ?? null,
    fieldErrors: Object.keys(body?.errors ?? {}),
  };
}

export function fetchMyProductReview(baseUrl, buildRequestInit, productId, signal) {
  return getData(
    baseUrl,
    buildRequestInit,
    `/api/customers/products/${encodeURIComponent(productId)}/reviews/mine`,
    signal,
    'fetchMyProductReview',
  ).then((data) => ({
    eligible: Boolean(data.eligible),
    review: data.review ?? null,
    rules: requireRules(data, 'fetchMyProductReview'),
  }));
}

export function submitProductReview(baseUrl, buildRequestInit, productId, { rating, text }) {
  return send(baseUrl, buildRequestInit, `/api/customers/products/${encodeURIComponent(productId)}/reviews`, { rating, text });
}

export function fetchPendingStoreFeedback(baseUrl, buildRequestInit, signal) {
  return getData(baseUrl, buildRequestInit, '/api/customers/store-feedback/pending', signal, 'fetchPendingStoreFeedback')
    .then((data) => ({ order: data.order ?? null, rules: requireRules(data, 'fetchPendingStoreFeedback') }));
}

export function submitStoreFeedback(baseUrl, buildRequestInit, { orderId, rating, text }) {
  return send(baseUrl, buildRequestInit, '/api/customers/store-feedback', { order_id: orderId, rating, text });
}

export function fetchMyReviews(baseUrl, buildRequestInit, signal) {
  return getData(baseUrl, buildRequestInit, '/api/customers/reviews/mine', signal, 'fetchMyReviews').then((data) => ({
    product_reviews: Array.isArray(data.product_reviews) ? data.product_reviews : [],
    store_reviews: Array.isArray(data.store_reviews) ? data.store_reviews : [],
    rules: requireRules(data, 'fetchMyReviews'),
  }));
}
