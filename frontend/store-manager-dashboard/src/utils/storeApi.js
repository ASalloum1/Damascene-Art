// Session helpers and store-manager API calls.
//
// Ported from the archived integration attempt (tag
// archive/frontend-panels-backend-api) and adapted to the current backend:
// routes live in backend/routes/StoreManager.php under /api/store-manager,
// every response is `{ message, data }`, and apiFetch unwraps `data`.
//
import { apiFetch } from '../api/_client.js';

const STORE_MANAGER_TYPES = new Set(['store-manager', 'online-manager']);
const BASE = '/api/store-manager';
const ONLINE_BASE = '/api/online-manager';

function normalizeType(user) {
  return String(user?.type || user?.actor_type || '').replace(/_/g, '-');
}

export function isStoreManager(user) {
  return STORE_MANAGER_TYPES.has(normalizeType(user));
}

export function isOnlineManager(user) {
  return normalizeType(user) === 'online-manager';
}

function transferApi(base) {
  return {
    transfers: (token, signal) => apiFetch(`${base}/transfers`, { token, signal }),
    createTransfer: (token, body) => apiFetch(`${base}/transfers`, { method: 'POST', body, token }),
    shipTransfer: (token, transferId, idempotencyKey) => apiFetch(`${base}/transfers/${transferId}/ship`, {
      method: 'POST', body: { idempotency_key: idempotencyKey }, token,
    }),
    receiveTransfer: (token, transferId, quantity, idempotencyKey) => apiFetch(`${base}/transfers/${transferId}/receipt`, {
      method: 'POST', body: { quantity, idempotency_key: idempotencyKey }, token,
    }),
    reportFoundTransfer: (token, transferId, quantity, idempotencyKey) => apiFetch(`${base}/transfers/${transferId}/report-found`, {
      method: 'POST', body: { quantity, idempotency_key: idempotencyKey }, token,
    }),
    resolveFoundTransfer: (token, transferId, quantity, idempotencyKey) => apiFetch(`${base}/transfers/${transferId}/resolve-found`, {
      method: 'POST', body: { quantity, idempotency_key: idempotencyKey }, token,
    }),
    resolveLostTransfer: (token, transferId, quantity, reason, idempotencyKey) => apiFetch(`${base}/transfers/${transferId}/resolve-lost`, {
      method: 'POST', body: { quantity, reason, idempotency_key: idempotencyKey }, token,
    }),
    cancelTransfer: (token, transferId, idempotencyKey) => apiFetch(`${base}/transfers/${transferId}/cancel`, {
      method: 'POST', body: { idempotency_key: idempotencyKey }, token,
    }),
  };
}

export function isAuthError(error) {
  return error?.status === 401;
}

// ── Endpoints (all return the unwrapped `data` object) ──────────────
// GET /profile    → { profile: { id, full_name, email, role, store: { id, name } | null, ... } }
// GET /dashboard  → { summary, recent_orders, top_products, sales_last_7_days }
// GET /products   → { products: [{ id, name, price, stock, status, status_label, rating, store, category, ... }] }
// GET /orders     → { orders: [{ id, order_number, customer, email, products_count, amount, payment_method_label, status, date, items, ... }] }
//
// Product stock and card changes go through review requests; POS sales are
// confirmed from the leased POS draft (/pos/draft/*) of the manager's store.
// POST   /product-requests       intake or card-change proposal
// GET    /product-requests       this location's request history
// GET    /pos/products           location-scoped sale search
// POST   /pos/draft/sale         confirmed sale and stock movement
// POST   /orders/{id}/status     { status: 'cancelled'|... } → { order }
// Validation failures are 422 `{ message, errors: { field: [text] } }`; a
// store or category problem is 422 `{ message }` only.
export const storeApi = {
  ...transferApi(BASE),
  settlements: (token, signal) => apiFetch(`${BASE}/settlements`, { token, signal }),
  receiveSettlement: (token, settlementId, body) => apiFetch(`${BASE}/settlements/${settlementId}/receipts`, { method: 'POST', body, token }),
  notifications: (token, signal) => apiFetch(`${BASE}/notifications`, { token, signal }),
  markNotificationRead: (token, notificationId) => apiFetch(`${BASE}/notifications/${notificationId}/read`, { method: 'POST', token }),
  markAllNotificationsRead: (token) => apiFetch(`${BASE}/notifications/read-all`, { method: 'POST', token }),
  profile: (token, signal) => apiFetch(`${BASE}/profile`, { token, signal }),
  updateProfile: (token, body) => apiFetch(`${BASE}/profile`, { method: 'PUT', body, token }),
  // Success revokes every session of the account (#91), this one included.
  updatePassword: (token, body) => apiFetch(`${BASE}/profile/password`, { method: 'PUT', body, token }),
  dashboard: (token, signal) => apiFetch(`${BASE}/dashboard`, { token, signal }),
  dailyLog: (token, query, signal) => apiFetch(`${BASE}/daily-log`, { query, token, signal }),
  messages: (token, signal) => apiFetch(`${BASE}/messages`, { token, signal }),
  updateMessageStatus: (token, kind, messageId, body) => apiFetch(`${BASE}/messages/${kind}/${messageId}/status`, { method: 'POST', body, token }),
  financialReport: (token, query, signal) => apiFetch(`${BASE}/reports/financial`, { query, token, signal }),
  treasuryReport: (token, query, signal) => apiFetch(`${BASE}/treasury`, { query, token, signal }),
  recordTreasuryCount: (token, body) => apiFetch(`${BASE}/treasury/counts`, { method: 'POST', body, token }),
  products: (token, signal) => apiFetch(`${BASE}/products`, { token, signal }),
  productImages: (token, productId, signal) => apiFetch(`${BASE}/products/${productId}/images`, { token, signal }),
  productRequests: (token, signal) => apiFetch(`${BASE}/product-requests`, { token, signal }),
  submitProductRequest: (token, body) =>
    apiFetch(`${BASE}/product-requests`, { method: 'POST', body, token }),
  generateProductRequestScene: (token, requestId, body) =>
    apiFetch(`${BASE}/product-requests/${requestId}/scene`, { method: 'POST', body, token }),
  addProductRequestSceneToGallery: (token, requestId) =>
    apiFetch(`${BASE}/product-requests/${requestId}/gallery/scene`, { method: 'POST', token }),
  posProducts: (token, search, signal) => apiFetch(`${BASE}/pos/products${search ? `?${new URLSearchParams({ search })}` : ''}`, { token, signal }),
  posLease: (token, body) => apiFetch(`${BASE}/pos/draft/lease`, { method: 'POST', body, token }),
  posRelease: (token, body) => apiFetch(`${BASE}/pos/draft/lease`, { method: 'DELETE', body, token }),
  posDraftCoupon: (token, body) => apiFetch(`${BASE}/pos/draft/coupon`, { method: 'PUT', body, token }),
  posDraftLine: (token, body) => apiFetch(`${BASE}/pos/draft/line`, { method: 'PUT', body, token }),
  posReview: (token, body) => apiFetch(`${BASE}/pos/draft/review`, { method: 'POST', body, token }),
  posEdit: (token, body) => apiFetch(`${BASE}/pos/draft/edit`, { method: 'POST', body, token }),
  posDraftSale: (token, body) => apiFetch(`${BASE}/pos/draft/sale`, { method: 'POST', body, token }),
  posAcknowledge: (token, id, body) => apiFetch(`${BASE}/pos/draft/scans/${id}/ack`, { method: 'POST', body, token }),
  posPhones: (token) => apiFetch(`${BASE}/pos/phones`, { token }),
  posPairingCode: (token) => apiFetch(`${BASE}/pos/pairing-codes`, { method: 'POST', token }),
  posPairingStatus: (token, id) => apiFetch(`${BASE}/pos/pairing-codes/${id}`, { token }),
  posRenamePhone: (token, id, body) => apiFetch(`${BASE}/pos/phones/${id}`, { method: 'PATCH', body, token }),
  posRevokePhone: (token, id) => apiFetch(`${BASE}/pos/phones/${id}`, { method: 'DELETE', token }),
  posRevokePhones: (token) => apiFetch(`${BASE}/pos/phones`, { method: 'DELETE', token }),
  recentSales: (token, signal) => apiFetch(`${BASE}/pos/return-sales`, { token, signal }),
  returnSale: (token, invoice) => apiFetch(`${BASE}/pos/return-sales`, { token, query: { invoice } }),
  posReturns: (token) => apiFetch(`${BASE}/pos/returns`, { token }),
  savePosReturn: (token, id, body) => apiFetch(`${BASE}/pos/returns${id ? `/${id}` : ''}`, { token, method: id ? 'PATCH' : 'POST', body }),
  confirmPosReturn: (token, id, revision) => apiFetch(`${BASE}/pos/returns/${id}/confirm`, { token, method: 'POST', body: { revision } }),
  deletePosReturn: (token, id, revision) => apiFetch(`${BASE}/pos/returns/${id}`, { token, method: 'DELETE', body: { revision } }),
  returnVisits: (token, signal) => apiFetch(`${BASE}/return-visits`, { token, signal }),
  lookupReturnOrder: (token, orderNumber, signal) => apiFetch(`${BASE}/return-orders?${new URLSearchParams({ order_number: orderNumber })}`, { token, signal }),
  createReturnVisit: (token, body) => apiFetch(`${BASE}/return-visits`, { method: 'POST', body, token }),
  updateReturnVisit: (token, visitId, body) => apiFetch(`${BASE}/return-visits/${visitId}`, { method: 'PATCH', body, token }),
  confirmReturnVisit: (token, visitId, body = {}) => apiFetch(`${BASE}/return-visits/${visitId}/confirm`, { method: 'POST', body, token }),
  deleteReturnVisit: (token, visitId) => apiFetch(`${BASE}/return-visits/${visitId}`, { method: 'DELETE', token }),
  damagedInventory: (token, signal) => apiFetch(`${BASE}/damaged-inventory`, { token, signal }),
  classifyDamagedInventory: (token, body) => apiFetch(`${BASE}/damaged-inventory`, { method: 'POST', body, token }),
  receiveDamagedRepair: (token, unitId, body = {}) => apiFetch(`${BASE}/damaged-inventory/${unitId}/repair-receipt`, { method: 'POST', body, token }),
  refusedParcels: (token, signal) => apiFetch(`${BASE}/refused-parcels`, { token, signal }),
  receiveRefusedParcel: (token, refusalId, body) => apiFetch(`${BASE}/refused-parcels/${refusalId}/receive`, { method: 'POST', body, token }),
  orders: (token, signal) => apiFetch(`${BASE}/orders`, { token, signal }),
  orderFulfillmentTasks: (token, signal) => apiFetch(`${BASE}/order-fulfillment-tasks`, { token, signal }),
  handoffFulfillmentTask: (token, allocationId) => apiFetch(`${BASE}/order-fulfillment-tasks/${allocationId}/handoff`, { method: 'POST', token }),
  reportFulfillmentShortage: (token, allocationId, note) => apiFetch(`${BASE}/order-fulfillment-tasks/${allocationId}/shortage`, { method: 'POST', body: { note }, token }),
  sendFulfillmentMessage: (token, allocationId, body) => apiFetch(`${BASE}/order-fulfillment-tasks/${allocationId}/messages`, { method: 'POST', body: { body }, token }),
  updateOrderStatus: (token, orderId, status) =>
    apiFetch(`${BASE}/orders/${orderId}/status`, { method: 'POST', body: { status }, token }),
  expensesVendors: (token, signal) => apiFetch(`${BASE}/expenses-vendors`, { token, signal }),
  createExpense: (token, body) => apiFetch(`${BASE}/expenses`, { method: 'POST', body, token }),
  createVendorInvoice: (token, body) => apiFetch(`${BASE}/vendor-invoices`, { method: 'POST', body, token }),
  createVendorPayment: (token, invoiceId, body) =>
    apiFetch(`${BASE}/vendor-invoices/${invoiceId}/payments`, { method: 'POST', body, token }),
  createVendorNote: (token, invoiceId, body) =>
    apiFetch(`${BASE}/vendor-invoices/${invoiceId}/notes`, { method: 'POST', body, token }),
  createVendorDiscount: (token, invoiceId, body) =>
    apiFetch(`${BASE}/vendor-invoices/${invoiceId}/discounts`, { method: 'POST', body, token }),
  updateVendorInvoiceStatus: (token, invoiceId, body) =>
    apiFetch(`${BASE}/vendor-invoices/${invoiceId}/status`, { method: 'PATCH', body, token }),
};

export const onlineManagerApi = {
  ...transferApi(ONLINE_BASE),
  dashboard: (token, signal) => apiFetch(`${ONLINE_BASE}/dashboard`, { token, signal }),
  dailyLog: (token, query, signal) => apiFetch(`${ONLINE_BASE}/daily-log`, { query, token, signal }),
  coupons: (token, signal) => apiFetch(`${ONLINE_BASE}/coupons`, { token, signal }),
  couponCustomers: (token, signal) => apiFetch(`${ONLINE_BASE}/coupons/customers`, { token, signal }),
  createCoupon: (token, body) => apiFetch(`${ONLINE_BASE}/coupons`, { method: 'POST', body, token }),
  updateCoupon: (token, audience, couponId, body) => apiFetch(`${ONLINE_BASE}/coupons/${audience}/${couponId}`, { method: 'PUT', body, token }),
  deleteCoupon: (token, audience, couponId) => apiFetch(`${ONLINE_BASE}/coupons/${audience}/${couponId}`, { method: 'DELETE', token }),
  messages: (token, signal) => apiFetch(`${ONLINE_BASE}/messages`, { token, signal }),
  updateMessageStatus: (token, kind, messageId, body) => apiFetch(`${ONLINE_BASE}/messages/${kind}/${messageId}/status`, { method: 'POST', body, token }),
  expensesVendors: (token, signal) => apiFetch(`${ONLINE_BASE}/expenses-vendors`, { token, signal }),
  createExpense: (token, body) => apiFetch(`${ONLINE_BASE}/expenses`, { method: 'POST', body, token }),
  createVendorInvoice: (token, body) => apiFetch(`${ONLINE_BASE}/vendor-invoices`, { method: 'POST', body, token }),
  createVendorPayment: (token, invoiceId, body) =>
    apiFetch(`${ONLINE_BASE}/vendor-invoices/${invoiceId}/payments`, { method: 'POST', body, token }),
  createVendorNote: (token, invoiceId, body) =>
    apiFetch(`${ONLINE_BASE}/vendor-invoices/${invoiceId}/notes`, { method: 'POST', body, token }),
  createVendorDiscount: (token, invoiceId, body) =>
    apiFetch(`${ONLINE_BASE}/vendor-invoices/${invoiceId}/discounts`, { method: 'POST', body, token }),
  updateVendorInvoiceStatus: (token, invoiceId, body) =>
    apiFetch(`${ONLINE_BASE}/vendor-invoices/${invoiceId}/status`, { method: 'PATCH', body, token }),
  settlements: (token, signal) => apiFetch(`${ONLINE_BASE}/settlements`, { token, signal }),
  financialReport: (token, query, signal) => apiFetch(`${ONLINE_BASE}/reports/financial`, { query, token, signal }),
  treasuryReport: (token, query, signal) => apiFetch(`${ONLINE_BASE}/treasury`, { query, token, signal }),
  recordTreasuryCount: (token, body) => apiFetch(`${ONLINE_BASE}/treasury/counts`, { method: 'POST', body, token }),
  sendSettlement: (token, body) => apiFetch(`${ONLINE_BASE}/settlements`, { method: 'POST', body, token }),
  notifications: (token, signal) => apiFetch(`${ONLINE_BASE}/notifications`, { token, signal }),
  markNotificationRead: (token, notificationId) => apiFetch(`${ONLINE_BASE}/notifications/${notificationId}/read`, { method: 'POST', token }),
  markAllNotificationsRead: (token) => apiFetch(`${ONLINE_BASE}/notifications/read-all`, { method: 'POST', token }),
  profile: (token, signal) => apiFetch(`${ONLINE_BASE}/profile`, { token, signal }),
  updateProfile: (token, body) => apiFetch(`${ONLINE_BASE}/profile`, { method: 'PUT', body, token }),
  // Success revokes every session of the account (#91), this one included.
  updatePassword: (token, body) => apiFetch(`${ONLINE_BASE}/profile/password`, { method: 'PUT', body, token }),
  returnRequests: (token, search = '', signal) => {
    const query = search ? `?${new URLSearchParams({ q: search })}` : '';
    return apiFetch(`${ONLINE_BASE}/return-requests${query}`, { token, signal });
  },
  closeReturnFollowup: (token, itemId, note) => apiFetch(`${ONLINE_BASE}/return-followups/${itemId}/close`, { method: 'POST', body: { note }, token }),
  orders: (token, signal) => apiFetch(`${ONLINE_BASE}/orders`, { token, signal }),
  order: (token, orderId, signal) => apiFetch(`${ONLINE_BASE}/orders/${orderId}`, { token, signal }),
  receiveOrderAllocation: (token, orderId, allocationId) => apiFetch(`${ONLINE_BASE}/orders/${orderId}/allocations/${allocationId}/receive`, { method: 'POST', token }),
  replaceOrderAllocation: (token, orderId, allocationId, sourceStoreId) => apiFetch(`${ONLINE_BASE}/orders/${orderId}/allocations/${allocationId}/replace`, { method: 'POST', body: { source_store_id: sourceStoreId }, token }),
  sendFulfillmentMessage: (token, orderId, allocationId, body) => apiFetch(`${ONLINE_BASE}/orders/${orderId}/allocations/${allocationId}/messages`, { method: 'POST', body: { body }, token }),
  cancelOrder: (token, orderId) => apiFetch(`${ONLINE_BASE}/orders/${orderId}/cancel`, { method: 'POST', token }),
  shipOrder: (token, orderId, price) => apiFetch(`${ONLINE_BASE}/orders/${orderId}/ship`, {
    method: 'POST', body: { agreed_shipping_price: price }, token,
  }),
  deliverOrder: (token, orderId) => apiFetch(`${ONLINE_BASE}/orders/${orderId}/deliver`, { method: 'POST', token }),
  // body: { reason: 'defect' | 'no_defect', destination_store_id, note }
  refuseOrder: (token, orderId, body) => apiFetch(`${ONLINE_BASE}/orders/${orderId}/refuse`, { method: 'POST', body, token }),
  refusedParcels: (token, signal) => apiFetch(`${ONLINE_BASE}/refused-parcels`, { token, signal }),
  // Body: { courier_paid, units: [{ product_cart_id, unit_ordinal, condition: 'intact' | 'damaged' | 'missing', note }] }
  receiveRefusedParcel: (token, refusalId, body) => apiFetch(`${ONLINE_BASE}/refused-parcels/${refusalId}/receive`, { method: 'POST', body, token }),
  products: (token, signal) => apiFetch(`${ONLINE_BASE}/products`, { token, signal }),
  productImages: (token, productId, signal) => apiFetch(`${ONLINE_BASE}/products/${productId}/images`, { token, signal }),
  productRequests: (token, signal) => apiFetch(`${ONLINE_BASE}/product-requests`, { token, signal }),
  myProductRequests: (token, signal) => apiFetch(`${ONLINE_BASE}/product-requests/mine`, { token, signal }),
  submitRestockRequest: (token, body) => apiFetch(`${ONLINE_BASE}/product-requests/restock`, { method: 'POST', body, token }),
  reviews: (token, signal) => apiFetch(`${ONLINE_BASE}/reviews`, { token, signal }),
  updateReviewStatus: (token, source, reviewId, { status, reason }) =>
    apiFetch(`${ONLINE_BASE}/reviews/${source}/${reviewId}/status`, { method: 'POST', body: reason ? { status, reason } : { status }, token }),
  saveReviewPublicReply: (token, source, reviewId, { text }) =>
    apiFetch(`${ONLINE_BASE}/reviews/${source}/${reviewId}/public-reply`, { method: 'POST', body: { text }, token }),
  removeReviewPublicReply: (token, source, reviewId) =>
    apiFetch(`${ONLINE_BASE}/reviews/${source}/${reviewId}/public-reply`, { method: 'DELETE', token }),
  reviewEvents: (token, source, reviewId, signal) =>
    apiFetch(`${ONLINE_BASE}/reviews/${source}/${reviewId}/events`, { token, signal }),
  replyToReview: (token, source, reviewId, body) =>
    apiFetch(`${ONLINE_BASE}/reviews/${source}/${reviewId}/reply`, { method: 'POST', body, token }),
  locationStock: (token, productId) =>
    apiFetch(`${ONLINE_BASE}/location-stock${productId ? `/${productId}` : ''}`, { token }),
  reviewProductRequest: (token, requestId, body) =>
    apiFetch(`${ONLINE_BASE}/product-requests/${requestId}/review`, { method: 'POST', body, token }),
  addProductRequestSceneToGallery: (token, requestId) =>
    apiFetch(`${ONLINE_BASE}/product-requests/${requestId}/gallery/scene`, { method: 'POST', token }),
  directAddProductRequest: (token, body) =>
    apiFetch(`${ONLINE_BASE}/product-requests/direct-add`, { method: 'POST', body, token }),
  updateSourceOrder: (token, storeIds) =>
    apiFetch(`${ONLINE_BASE}/sources/order`, {
      method: 'PUT',
      body: { store_ids: storeIds },
      token,
    }),
  updateSourceStatus: (token, storeId, enabled) =>
    apiFetch(`${ONLINE_BASE}/sources/${storeId}/status`, {
      method: 'PUT',
      body: { enabled },
      token,
    }),
  updateCatalogCard: (token, productId, card) =>
    apiFetch(`${ONLINE_BASE}/products/${productId}`, { method: 'PUT', body: card, token }),
  updateProductOnlineVisibility: (token, productId, visible) =>
    apiFetch(`${ONLINE_BASE}/products/${productId}/online-visibility`, { method: 'PUT', body: { visible }, token }),
  updateProductSource: (token, productId, storeId, visible) =>
    apiFetch(`${ONLINE_BASE}/products/${productId}/sources/${storeId}`, {
      method: 'PUT',
      body: { visible },
      token,
    }),
};

// Field messages from a 422 response, first message per field:
// { name: 'The name field is required.' }. Empty for any other error.
export function validationErrors(error) {
  if (error?.status !== 422) return {};
  const errors = error.body?.errors;
  if (!errors || typeof errors !== 'object') return {};
  return Object.fromEntries(
    Object.entries(errors).map(([field, messages]) => [
      field,
      Array.isArray(messages) ? messages[0] : String(messages),
    ]),
  );
}
