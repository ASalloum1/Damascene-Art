import { customerFetch } from '../api/customerAuth.js';
// Small helpers for the customer API (backend/routes/Customers.php).

/** Parses a JSON body, or returns {} when the body is empty or not JSON. */
export async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

// Laravel's English validation messages, matched by phrase, in Arabic.
const VALIDATION_MESSAGES = [
  [/has already been taken/i, 'هذه القيمة مستخدمة في حساب آخر'],
  [/must be a valid email/i, 'أدخل بريدًا إلكترونيًا صحيحًا'],
  [/confirmation does not match/i, 'التأكيد لا يطابق كلمة المرور الجديدة'],
  [/must be at least/i, 'القيمة أقصر من المسموح'],
  [/must not be greater than/i, 'القيمة أطول من المسموح'],
  [/is required/i, 'هذا الحقل مطلوب'],
];

function translateValidationMessage(message) {
  const match = VALIDATION_MESSAGES.find(([pattern]) => pattern.test(message));
  return match ? match[1] : 'القيمة غير صالحة';
}

/**
 * Turns a 422 body from ValidatesApiRequests ({ message, errors: { field: [msg] } })
 * into { field: 'Arabic message' }, one message per field.
 */
export function fieldErrorsFrom(data) {
  const errors = data?.errors;
  if (!errors || typeof errors !== 'object') return {};
  return Object.fromEntries(
    Object.entries(errors).map(([field, messages]) => [
      field,
      translateValidationMessage(Array.isArray(messages) ? messages[0] ?? '' : String(messages)),
    ]),
  );
}

/**
 * GET /api/customers/carts/rate-feedbacks lists the rating and feedback of
 * every cart in the store, for all customers. Keep the ones on this
 * customer's own orders (from GET /api/customers/orders) that carry a rating
 * or a comment.
 */
export function pickMyReviews(carts, myOrders) {
  if (!Array.isArray(carts) || !Array.isArray(myOrders)) return [];
  const ordersById = new Map(myOrders.map((order) => [order.id, order]));
  return carts
    .filter((cart) => ordersById.has(cart.id))
    .filter((cart) => (cart.rate !== null && cart.rate !== undefined) || Boolean(cart.feedback))
    .map((cart) => ({ ...cart, order: ordersById.get(cart.id) }));
}

/**
 * Loads this customer's reviews: their order ratings and feedback.
 * Throws when either request fails.
 */
export async function fetchMyReviews(baseUrl, buildRequestInit, signal) {
  const init = buildRequestInit({ method: 'GET', signal });
  const [feedbackResponse, ordersResponse] = await Promise.all([
    customerFetch(`${baseUrl}/api/customers/carts/rate-feedbacks`, init),
    customerFetch(`${baseUrl}/api/customers/orders`, init),
  ]);
  if (!feedbackResponse.ok) throw new Error(`rate-feedbacks: HTTP ${feedbackResponse.status}`);
  if (!ordersResponse.ok) throw new Error(`orders: HTTP ${ordersResponse.status}`);
  const [feedbackData, ordersData] = await Promise.all([
    readJson(feedbackResponse),
    readJson(ordersResponse),
  ]);
  return pickMyReviews(feedbackData?.data?.carts, ordersData?.data?.orders);
}
