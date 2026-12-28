// Admin API client (talks to the Laravel backend).
//
// Ported from the `archive/frontend-panels-backend-api` tag and checked
// against backend/routes/Api.php and backend/routes/Admin.php. Only the
// routes the panel calls today are listed; later pages add theirs here.
//
// Every backend response is `{ message, data }`. `request` returns `data`
// and throws ApiError (with `status` and the parsed `body`) on non-2xx or
// when the server cannot be reached (`status` 0). The error's `message` is the
// page's own copy from `apiErrorMessages.mjs` (#243), never the server's text,
// which stays on `serverMessage` for logs; a caller passes `errorMessages`
// (`byStatus`, `byField`, `byCode`, `fallback`) to name its own.
//
// Authenticated requests use the staff cookie session. Public requests such
// as category lookup bypass the staff session wrapper.

import { apiBaseUrl } from '../config/index.js';
import { createApiError, pageLanguage } from '../../../shared/apiErrorMessages.mjs';
import { staffSession } from '../../../shared/browserStaffSession.mjs';

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export const ENDPOINTS = {
  profile: '/api/admin/profile',
  dashboard: '/api/admin/dashboard',
  dailyLog: '/api/admin/daily-log',
  financialReport: '/api/admin/reports/financial',
  treasury: '/api/admin/treasury',
  managementTreasury: '/api/admin/treasury/management',
  treasuryWithdrawals: '/api/admin/treasury/withdrawals',
  treasurySpending: '/api/admin/treasury/spending',
  managementDeposits: '/api/admin/treasury/deposits',
  treasuryFunding: '/api/admin/treasury/funding',
  treasuryCounts: '/api/admin/treasury/counts',
  treasuryVarianceAdjustments: '/api/admin/treasury/variance-adjustments',
  treasuryReversals: '/api/admin/treasury/reversals',
  treasuryCount: (countId) => `/api/admin/treasury/counts/${countId}`,
  coupons: '/api/admin/coupons',
  couponCustomers: '/api/admin/coupons/customers',
  coupon: (audience, couponId) => `/api/admin/coupons/${audience}/${couponId}`,
  users: '/api/admin/users',
  user: (userId) => `/api/admin/users/${userId}`,
  userStatus: (userId) => `/api/admin/users/${userId}/status`,
  userPassword: (userId) => `/api/admin/users/${userId}/reset-password`,
  userDisableImpact: (userId) => `/api/admin/users/${userId}/disable-impact`,
  stores: '/api/admin/stores',
  store: (storeId) => `/api/admin/stores/${storeId}`,
  storeStatus: (storeId) => `/api/admin/stores/${storeId}/status`,
  warehouseAllowances: '/api/admin/warehouse-allowances',
  warehouseAllowance: (productId) => `/api/admin/warehouse-allowances/${productId}`,
  stockTransfers: '/api/admin/transfers',
  finishedTransfers: '/api/admin/transfers/finished',
  stockTransfer: (transferId) => `/api/admin/transfers/${transferId}`,
  branchSettlements: '/api/admin/branch-settlements',
  branchSettlement: (settlementId) => `/api/admin/branch-settlements/${settlementId}`,
  notifications: '/api/admin/notifications',
  notificationRead: (notificationId) => `/api/admin/notifications/${notificationId}/read`,
  notificationsReadAll: '/api/admin/notifications/read-all',
  specialRequests: '/api/admin/special-requests',
  specialRequestRead: (requestId) => `/api/admin/special-requests/${requestId}/read`,
  specialRequestMove: (requestId, move) => `/api/admin/special-requests/${requestId}/${move}`,
  specialRequestsLog: '/api/admin/special-requests/log',
  products: '/api/admin/products',
  productRequests: '/api/admin/product-requests',
  productRequestLocations: '/api/admin/product-requests/locations',
  restockComparison: (lineId) => `/api/admin/product-requests/restock/${lineId}/comparison`,
  restockAllocations: (lineId) => `/api/admin/product-requests/restock/${lineId}/allocations`,
  restockLineAction: (lineId, action) => `/api/admin/product-requests/restock/${lineId}/${action}`,
  product: (productId) => `/api/admin/products/${productId}`,
  productStatus: (productId) => `/api/admin/products/${productId}/status`,
  orders: '/api/admin/orders',
  expenseVendors: '/api/admin/expenses-vendors',
  expenseCorrection: (expenseId) => `/api/admin/expenses-vendors/expenses/${expenseId}/correction`,
  courierPayment: (refusalId) => `/api/admin/refused-parcels/${refusalId}/courier-payment`,
  vendorPaymentCorrection: (paymentId) => `/api/admin/expenses-vendors/vendor-payments/${paymentId}/correction`,
  vendorDiscountCorrection: (discountId) => `/api/admin/expenses-vendors/vendor-discounts/${discountId}/correction`,
  vendorNoteCorrection: (noteId) => `/api/admin/expenses-vendors/vendor-notes/${noteId}/correction`,
  order: (orderId) => `/api/admin/orders/${orderId}`,
  orderStatus: (orderId) => `/api/admin/orders/${orderId}/status`,
  orderFulfillmentTasks: '/api/admin/order-fulfillment-tasks',
  orderFulfillmentHandoff: (allocationId) => `/api/admin/order-fulfillment-tasks/${allocationId}/handoff`,
  orderFulfillmentUndoHandoff: (allocationId) => `/api/admin/order-fulfillment-tasks/${allocationId}/undo-handoff`,
  orderFulfillmentShortage: (allocationId) => `/api/admin/order-fulfillment-tasks/${allocationId}/shortage`,
  orderFulfillmentMessage: (allocationId) => `/api/admin/order-fulfillment-tasks/${allocationId}/messages`,
  reviews: '/api/admin/reviews',
  reviewStatus: (source, reviewId) => `/api/admin/reviews/${source}/${reviewId}/status`,
  reviewPublicReply: (source, reviewId) => `/api/admin/reviews/${source}/${reviewId}/public-reply`,
  reviewEvents: (source, reviewId) => `/api/admin/reviews/${source}/${reviewId}/events`,
  adminCategories: '/api/admin/categories',
  adminCategory: (categoryId) => `/api/admin/categories/${categoryId}`,
  adminCategoriesReorder: '/api/admin/categories/reorder',
};

function buildUrl(path, query) {
  const url = new URL(`${apiBaseUrl}${path.startsWith('/') ? '' : '/'}${path}`, window.location.origin);
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function parseBody(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: object, signal?: AbortSignal }} [options]
 */
async function request(path, { method = 'GET', body, signal, query, errorMessages } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) {
    if (!(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  }
  let response;
  try {
    const url = buildUrl(path, query);
    response = await staffSession.request(`${new URL(url).pathname}${new URL(url).search}`, {
      method,
      headers,
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError' || signal?.aborted) throw error;
    const failure = createApiError(0, null, errorMessages, ApiError);
    failure.cause = error;
    throw failure;
  }

  const payload = await parseBody(response);

  if (!response.ok) {
    throw createApiError(response.status, payload, errorMessages, ApiError);
  }

  return payload?.data ?? null;
}

const PANEL_ERRORS = {
  0: ['تعذّر الاتصال بالخادم، تأكد من أنه يعمل ثم أعد المحاولة', 'Could not reach the server. Check that it is running, then try again.'],
  401: ['انتهت الجلسة، سجّل الدخول من جديد', 'Your session has ended. Sign in again.'],
  403: ['هذا الحساب لا يملك صلاحية لوحة الإدارة', 'This account has no access to the admin panel.'],
  404: ['العنصر المطلوب غير موجود، ربما حُذف للتو', 'The requested item was not found. It may have just been deleted.'],
  422: ['بعض الحقول غير صالحة، راجعها ثم أعد المحاولة', 'Some fields are not valid. Review them and try again.'],
};

/**
 * Message in the page's language for an error thrown by `request`. Backend messages
 * are in English, so the panel shows its own text and keeps the server's in logs.
 * Text shown during render passes `lang`, so it follows a language change at once.
 */
export function describeApiError(error, fallback, lang = pageLanguage()) {
  const pick = ([ar, en]) => (lang === 'en' ? en : ar);
  const unknown = fallback ?? pick(['حدث خطأ غير متوقع، حاول مرة أخرى', 'Something went wrong. Try again.']);
  if (!(error instanceof ApiError)) return unknown;
  if (error.status === 422) {
    const errors = error.body?.errors;
    return errors && typeof errors === 'object' && Object.keys(errors).length > 0 ? pick(PANEL_ERRORS[422]) : unknown;
  }
  return PANEL_ERRORS[error.status] ? pick(PANEL_ERRORS[error.status]) : unknown;
}

/** GET /api/admin/profile → { profile } */
export function fetchProfile(options) {
  return request(ENDPOINTS.profile, options);
}

// ── Coupons ────────────────────────────────────────────────────────────

/** GET /api/admin/coupons → { coupons } (public and VIP) */
export function fetchCoupons(signal) {
  return request(ENDPOINTS.coupons, { signal });
}

/** GET /api/admin/coupons/customers → { customers: [{ id, name, email }] } (active customers) */
export function fetchCouponCustomers(signal) {
  return request(ENDPOINTS.couponCustomers, { signal });
}

/** POST /api/admin/coupons { name, code, type, value, audience, customer_ids?, is_active } → { coupon } */
export function createCoupon(body) {
  return request(ENDPOINTS.coupons, { method: 'POST', body });
}

/** PUT /api/admin/coupons/{audience}/{id} → { coupon } */
export function updateCoupon(audience, couponId, body) {
  return request(ENDPOINTS.coupon(audience, couponId), { method: 'PUT', body });
}

/** DELETE /api/admin/coupons/{audience}/{id} */
export function deleteCoupon(audience, couponId) {
  return request(ENDPOINTS.coupon(audience, couponId), { method: 'DELETE' });
}

// ── Dashboard ──────────────────────────────────────────────────────────

/** GET /api/admin/dashboard → { summary, recent_orders, top_products, sales_last_7_days } */
export function fetchDashboard(options) {
  return request(ENDPOINTS.dashboard, options);
}

/** GET /api/admin/daily-log → { date, timezone, selected_store_id, stores, movements, entries } */
export function fetchDailyLog(query = {}, options = {}) {
  return request(ENDPOINTS.dailyLog, { ...options, query });
}

export function correctCourierPayment(refusalId, fields) {
  return request(ENDPOINTS.courierPayment(refusalId), { method: 'PATCH', body: fields });
}

/** GET /api/admin/reports/financial → channel sales, refunds, settlements, receivables and expenses. */
export function fetchFinancialReport({ from, to, store_id, signal }) {
  return request(ENDPOINTS.financialReport, { query: { from, to, store_id }, signal });
}

/** GET /api/admin/treasury → one selected site or the active-site summaries. */
export function fetchTreasury({ date, store_id, signal }) {
  return request(ENDPOINTS.treasury, { query: { date, store_id }, signal });
}

/** GET /api/admin/treasury/management → site cash accounts, management balance, and a page of its movements. */
export function fetchManagementTreasury(options) {
  return request(ENDPOINTS.managementTreasury, options);
}

/** POST /api/admin/treasury/variance-adjustments → an idempotent, reasoned adjustment closing the latest count's variance. */
export function createTreasuryVarianceAdjustment(body) {
  return request(ENDPOINTS.treasuryVarianceAdjustments, { method: 'POST', body });
}

/** POST /api/admin/treasury/reversals → an idempotent, reasoned reversal of one posted treasury operation. */
export function createTreasuryReversal(body) {
  return request(ENDPOINTS.treasuryReversals, { method: 'POST', body });
}

/** POST /api/admin/treasury/withdrawals → one atomic site-to-management cash transfer. */
export function createTreasuryWithdrawal(body) {
  return request(ENDPOINTS.treasuryWithdrawals, { method: 'POST', body });
}

/** POST /api/admin/treasury/spending → an idempotent management cash disbursement. */
export function createManagementSpending(body) {
  return request(ENDPOINTS.treasurySpending, { method: 'POST', body });
}

/** POST /api/admin/treasury/deposits → an idempotent, noted management cash deposit. */
export function createManagementDeposit(body) {
  return request(ENDPOINTS.managementDeposits, { method: 'POST', body });
}

/** POST /api/admin/treasury/funding → an atomic management-to-site cash transfer. */
export function createStoreTreasuryFunding(body) {
  return request(ENDPOINTS.treasuryFunding, { method: 'POST', body });
}

/** POST /api/admin/treasury/counts → a durable, idempotent physical cash count. */
export function createTreasuryCashCount(body) {
  return request(ENDPOINTS.treasuryCounts, { method: 'POST', body });
}

/** GET /api/admin/treasury/counts → actual count history. */
export function fetchTreasuryCounts({ from, to, store_id, signal } = {}) {
  return request(ENDPOINTS.treasuryCounts, { query: { from, to, store_id }, signal });
}

/** GET /api/admin/treasury/counts/{id} → count detail from a notification. */
export function fetchTreasuryCount(countId, options) {
  return request(ENDPOINTS.treasuryCount(countId), options);
}

// ── Products ───────────────────────────────────────────────────────────

/** GET /api/admin/products → { products } */
export function fetchProducts(options) {
  return request(ENDPOINTS.products, options);
}

/** PUT /api/admin/products/{id} → { product } */
export function updateProduct(productId, fields) {
  if (fields instanceof FormData) {
    fields.append('_method', 'PUT');
    return request(ENDPOINTS.product(productId), { method: 'POST', body: fields });
  }
  return request(ENDPOINTS.product(productId), { method: 'PUT', body: fields });
}

/** DELETE /api/admin/products/{id} → [] */
export function deleteProduct(productId) {
  return request(ENDPOINTS.product(productId), { method: 'DELETE' });
}

/** POST /api/admin/products/{id}/status → { product } */
export function updateProductStatus(productId, status) {
  return request(ENDPOINTS.productStatus(productId), {
    method: 'POST',
    body: { status },
  });
}

/** GET /api/admin/online-catalog → { sources, products } (online-visibility state, #59) */
export function fetchOnlineCatalog(options) {
  return request('/api/admin/online-catalog', options);
}

/** PUT /api/admin/online-sources/{store}/status → { source } */
export function updateOnlineSourceStatus(storeId, enabled) {
  return request(`/api/admin/online-sources/${storeId}/status`, { method: 'PUT', body: { enabled } });
}

/** PUT /api/admin/online-sources/order → { sources } */
export function updateOnlineSourceOrder(storeIds) {
  return request('/api/admin/online-sources/order', { method: 'PUT', body: { store_ids: storeIds } });
}

/** PUT /api/admin/products/{product}/online-sources/{store} → { source } */
export function updateProductOnlineSource(productId, storeId, visible) {
  return request(`/api/admin/products/${productId}/online-sources/${storeId}`, { method: 'PUT', body: { visible } });
}

/** PUT /api/admin/products/{product}/online-visibility → { product } */
export function updateProductOnlineVisibility(productId, visible) {
  return request(`/api/admin/products/${productId}/online-visibility`, { method: 'PUT', body: { visible } });
}

/** GET /api/admin/product-requests → { requests, page }: the open ones, one by its id, or a page of all of them. */
export function fetchProductRequests(query, signal) {
  return request(ENDPOINTS.productRequests, { query, signal });
}

/** GET /api/admin/product-requests/locations → { locations } */
export function fetchProductRequestLocations(options) {
  return request(ENDPOINTS.productRequestLocations, options);
}

export function fetchRestockComparison(lineId, days, options) {
  return request(ENDPOINTS.restockComparison(lineId), { ...options, query: { days } });
}

export function allocateRestockLine(lineId, fields) {
  return request(ENDPOINTS.restockAllocations(lineId), { method: 'POST', body: fields });
}

export function updateRestockLine(lineId, action, fields) {
  return request(ENDPOINTS.restockLineAction(lineId, action), { method: 'POST', body: fields });
}

export function addProductRequestSceneToGallery(requestId) {
  return request(`${ENDPOINTS.productRequests}/${requestId}/gallery/scene`, { method: 'POST' });
}

/** POST /api/admin/product-requests/{id}/review → { request } */
export function reviewProductRequest(requestId, fields) {
  return request(`${ENDPOINTS.productRequests}/${requestId}/review`, { method: 'POST', body: fields });
}

/** POST /api/admin/product-requests/direct-add → { request } */
export function directAddProductRequest(fields) {
  return request(`${ENDPOINTS.productRequests}/direct-add`, { method: 'POST', body: fields });
}

// ── Users ──────────────────────────────────────────────────────────────
//
// A user is { id, first_name, last_name, full_name, email, phone, address,
// role ('admin' | 'store-manager' | 'customers'), role_label, status
// ('active' | 'disabled'), status_label, store_manager_id, store: { id, name }
// | null, registered_at, last_active_at }.

/**
 * GET /api/admin/users → { users }
 * @param {{ role?: string, status?: string, search?: string }} [filters]
 */
export function fetchUsers(filters = {}, options) {
  const query = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => value),
  ).toString();
  return request(query ? `${ENDPOINTS.users}?${query}` : ENDPOINTS.users, options);
}

/** POST /api/admin/users → { user }. Needs password + password_confirmation. */
export function createUser(fields) {
  return request(ENDPOINTS.users, { method: 'POST', body: fields });
}

/** PUT /api/admin/users/{id} → { user } */
export function updateUser(userId, fields) {
  return request(ENDPOINTS.user(userId), { method: 'PUT', body: fields });
}

/** POST /api/admin/users/{id}/status → { user } */
export function updateUserStatus(userId, status) {
  return request(ENDPOINTS.userStatus(userId), { method: 'POST', body: { status } });
}

/** GET /api/admin/users/{id}/disable-impact → { impact }: what stopping this account would end, and what waits for its owner now. */
export function fetchUserDisableImpact(userId, options) {
  return request(ENDPOINTS.userDisableImpact(userId), options);
}

/** POST /api/admin/users/{id}/reset-password → [] */
export function resetUserPassword(userId, password, passwordConfirmation) {
  return request(ENDPOINTS.userPassword(userId), {
    method: 'POST',
    body: { password, password_confirmation: passwordConfirmation },
  });
}

// ── Stores ─────────────────────────────────────────────────────────────
//
// A store is { id, name, description, email, phone, address, status
// ('active' | 'disabled'), status_label, manager: { id (users.id),
// store_manager_id, name, email } | null, products_count, orders_count,
// monthly_revenue, employees_count }. Writes take `manager_id`, which is
// the store_managers.id (`store_manager_id` above), not the users.id.

/** GET /api/admin/stores → { stores } */
export function fetchStores(options) {
  return request(ENDPOINTS.stores, options);
}

/** POST /api/admin/stores → { store } */
export function createStore(fields) {
  return request(ENDPOINTS.stores, { method: 'POST', body: fields });
}

/** PUT /api/admin/stores/{id} → { store } */
export function updateStore(storeId, fields) {
  return request(ENDPOINTS.store(storeId), { method: 'PUT', body: fields });
}

/** POST /api/admin/stores/{id}/status → { store } */
export function updateStoreStatus(storeId, status) {
  return request(ENDPOINTS.storeStatus(storeId), { method: 'POST', body: { status } });
}

/** GET /api/admin/warehouse-allowances → { products } */
export function fetchWarehouseAllowances(options) {
  return request(ENDPOINTS.warehouseAllowances, options);
}

/** PUT /api/admin/warehouse-allowances → { results }; each row is saved or refused on its own */
export function updateWarehouseAllowances(grants) {
  return request(ENDPOINTS.warehouseAllowances, { method: 'PUT', body: { grants } });
}

/** PUT /api/admin/warehouse-allowances/{productId} → { allowance } */
export function updateWarehouseAllowance(productId, quantity) {
  return request(ENDPOINTS.warehouseAllowance(productId), {
    method: 'PUT',
    body: { quantity },
  });
}

/** GET /api/admin/transfers → { current_location, locations, products, balances, transfers, finished_count }; `transfers` are the ones that still go on */
export function fetchStockTransfers(options) {
  return request(ENDPOINTS.stockTransfers, { ...options, query: { open: 1 } });
}

/** GET /api/admin/transfers/finished { per_page, cursor, q, transfer } → { transfers, page } */
export function fetchFinishedTransfers(query, signal) {
  return request(ENDPOINTS.finishedTransfers, { query, signal });
}

/** POST /api/admin/transfers → { transfer } */
export function createStockTransfer(fields) {
  return request(ENDPOINTS.stockTransfers, { method: 'POST', body: fields });
}

/** POST transfer actions use an idempotency key per user action. */
export function performStockTransferAction(transferId, action, fields) {
  return request(`${ENDPOINTS.stockTransfer(transferId)}/${action}`, { method: 'POST', body: fields });
}

/** GET /api/admin/branch-settlements → { branches, settlements } */
export function fetchBranchSettlements(options) {
  return request(ENDPOINTS.branchSettlements, options);
}

/** POST /api/admin/branch-settlements/{id}/receipts → { settlement, receipt } */
export function receiveBranchSettlement(settlementId, fields) {
  return request(`${ENDPOINTS.branchSettlement(settlementId)}/receipts`, { method: 'POST', body: fields });
}

/** POST /api/admin/branch-settlements/{id}/shortfall-release → { settlement, resolution } */
export function releaseBranchSettlementShortfall(settlementId, fields) {
  return request(`${ENDPOINTS.branchSettlement(settlementId)}/shortfall-release`, { method: 'POST', body: fields });
}

/** GET /api/admin/special-requests → { requests }: custom orders and wholesale requests (spec #245). */
export function fetchSpecialRequests(options) {
  return request(ENDPOINTS.specialRequests, options);
}

/** PATCH /api/admin/special-requests/{id}/read { read } → { request } */
export function setSpecialRequestRead(requestId, read) {
  return request(ENDPOINTS.specialRequestRead(requestId), { method: 'PATCH', body: { read } });
}

// #260: stage moves. Each answers { request }; a move the stage does not allow throws
// ApiError 409 with `body.code` (request_decided, request_not_in_execution, stage_skipped).

/**
 * POST …/quote { price, message? }: sends the price to the customer in the request's support
 * conversation (started when it has none) and moves it to awaiting_customer (#245 round 4).
 */
export function quoteSpecialRequest(requestId, price, message) {
  return request(ENDPOINTS.specialRequestMove(requestId, 'quote'), { method: 'POST', body: { price, message: message || null } });
}

/** GET …/log?period= → one week or month of the requests log (#263); no period: the current month. */
export function fetchSpecialRequestsLog(period, options = {}) {
  return request(ENDPOINTS.specialRequestsLog, { ...options, query: period ? { period } : undefined });
}

/** POST …/accept { price }: the price agreed with the customer, in USD, above 0. */
export function acceptSpecialRequest(requestId, price) {
  return request(ENDPOINTS.specialRequestMove(requestId, 'accept'), { method: 'POST', body: { price } });
}

/** POST …/reject { reason? }: the store declined the order. */
export function rejectSpecialRequest(requestId, reason) {
  return request(ENDPOINTS.specialRequestMove(requestId, 'reject'), { method: 'POST', body: { reason: reason || null } });
}

/** POST …/close { note? }: the inquiry ended, or the customer chose not to go on. */
export function closeSpecialRequest(requestId, note) {
  return request(ENDPOINTS.specialRequestMove(requestId, 'close'), { method: 'POST', body: { note: note || null } });
}

/**
 * POST …/advance { status }: the next execution step, 'shipped' or 'completed'.
 * `details` carries `amount`, the amount received, on the step to 'completed' (#263).
 */
export function advanceSpecialRequest(requestId, status, details = {}) {
  return request(ENDPOINTS.specialRequestMove(requestId, 'advance'), { method: 'POST', body: { ...details, status } });
}

/** POST …/cancel { reason? }: stops an accepted request before delivery. */
export function cancelSpecialRequest(requestId, reason) {
  return request(ENDPOINTS.specialRequestMove(requestId, 'cancel'), { method: 'POST', body: { reason: reason || null } });
}

/** GET /api/admin/notifications { per_page, cursor, read, category } → { notifications, page } */
export function fetchNotifications(query, signal) {
  return request(ENDPOINTS.notifications, { query, signal });
}

/** POST /api/admin/notifications/{id}/read */
export function markNotificationRead(notificationId) {
  return request(ENDPOINTS.notificationRead(notificationId), { method: 'POST' });
}

/** POST /api/admin/notifications/read-all */
export function markAllNotificationsRead() {
  return request(ENDPOINTS.notificationsReadAll, { method: 'POST' });
}

// ── Orders ─────────────────────────────────────────────────────────────
//
// An order is { id, order_number ('ORD-…'), store (name, or 'متعدد'),
// stores: [{ id, name }], customer, email, products_count, items_count,
// amount, subtotal, discount, payment_method ('credit_card' | 'paypal' |
// 'bank_transfer' | 'cash_on_delivery'), payment_method_label, status
// ('new' | 'processing' | 'shipped' | 'completed' | 'cancelled' |
// 'returned'), status_label, date, shipping: { recipient_name,
// recipient_phone, country, city, street, zip_code, shipping_type_label,
// wrapping_type_label } | null, items: [{ product_id, product_name, store,
// quantity, price }] }. An item's `price` is the line total, not the unit
// price. Moving an order to or from 'cancelled'/'returned' restocks or
// de-stocks its products on the server.

/** GET /api/admin/orders → { orders } */
export function fetchOrders(options) {
  return request(ENDPOINTS.orders, options);
}

/** GET /api/admin/orders/{id} → { order } */
export function fetchOrder(orderId, options) {
  return request(ENDPOINTS.order(orderId), options);
}

/** POST /api/admin/orders/{id}/status → { order } */
export function updateOrderStatus(orderId, status) {
  return request(ENDPOINTS.orderStatus(orderId), { method: 'POST', body: { status } });
}

/** GET /api/admin/order-fulfillment-tasks → { tasks } */
export function fetchOrderFulfillmentTasks(options) {
  return request(ENDPOINTS.orderFulfillmentTasks, options);
}

/** POST /api/admin/order-fulfillment-tasks/{id}/handoff → { task } */
export function handoffOrderFulfillmentTask(allocationId) {
  return request(ENDPOINTS.orderFulfillmentHandoff(allocationId), { method: 'POST' });
}

/** POST /api/admin/order-fulfillment-tasks/{id}/undo-handoff → { task }, while the online store has not received it */
export function undoOrderFulfillmentHandoff(allocationId) {
  return request(ENDPOINTS.orderFulfillmentUndoHandoff(allocationId), { method: 'POST' });
}

/**
 * POST /api/admin/order-fulfillment-tasks/{id}/shortage → { task }
 * `part` is { quantity, out_of, idempotency_key } when only some of the pieces are missing.
 */
export function reportOrderFulfillmentShortage(allocationId, note, part) {
  return request(ENDPOINTS.orderFulfillmentShortage(allocationId), { method: 'POST', body: { note, ...part } });
}

/** POST /api/admin/order-fulfillment-tasks/{id}/messages → { message_item } */
export function sendOrderFulfillmentMessage(allocationId, body) {
  return request(ENDPOINTS.orderFulfillmentMessage(allocationId), { method: 'POST', body: { body } });
}

// ── Reviews ────────────────────────────────────────────────────────────
//
// A review is { id, source ('product' | 'customer'), customer (name, or null with
// no customer account), product (name, or null for a store rating or a deleted
// product), store (name | null), rating (1-5), text,
// status ('published' | 'pending' | 'rejected'), status_label, date }, plus the
// moderation fields in docs/api.md «Admin reviews». `id` is only unique within
// its `source`.

/** GET /api/admin/reviews → { reviews } */
export function fetchReviews(options) {
  return request(ENDPOINTS.reviews, options);
}

/** POST /api/admin/reviews/{source}/{id}/status → { review }. Hiding (`rejected`) needs a `reason`. */
export function updateReviewStatus(source, reviewId, { status, reason }) {
  return request(ENDPOINTS.reviewStatus(source, reviewId), {
    method: 'POST',
    body: reason ? { status, reason } : { status },
  });
}

/** POST /api/admin/reviews/{source}/{id}/public-reply → { review } */
export function saveReviewPublicReply(source, reviewId, { text }) {
  return request(ENDPOINTS.reviewPublicReply(source, reviewId), { method: 'POST', body: { text } });
}

/** DELETE /api/admin/reviews/{source}/{id}/public-reply → { review } */
export function removeReviewPublicReply(source, reviewId) {
  return request(ENDPOINTS.reviewPublicReply(source, reviewId), { method: 'DELETE' });
}

/** GET /api/admin/reviews/{source}/{id}/events → { events } */
export function fetchReviewEvents(source, reviewId, options) {
  return request(ENDPOINTS.reviewEvents(source, reviewId), options);
}

// ── Store expenses and vendor ledgers ──────────────────────────────────

/** GET /api/admin/expenses-vendors[?store_id=...] → { stores, expenses, invoices, vendors, treasury_movements, totals } */
export function fetchExpenseVendorLedger(storeId, options) {
  const query = storeId ? `?store_id=${encodeURIComponent(storeId)}` : '';
  return request(`${ENDPOINTS.expenseVendors}${query}`, options);
}

/** PATCH /api/admin/expenses-vendors/expenses/{id}/correction → { expense } */
export function correctStoreExpense(expenseId, fields) {
  return request(ENDPOINTS.expenseCorrection(expenseId), { method: 'PATCH', body: fields });
}

/** PATCH /api/admin/expenses-vendors/vendor-payments/{id}/correction → { payment } */
export function correctVendorPayment(paymentId, fields) {
  return request(ENDPOINTS.vendorPaymentCorrection(paymentId), { method: 'PATCH', body: fields });
}

/** PATCH /api/admin/expenses-vendors/vendor-discounts/{id}/correction → { discount } */
export function correctVendorDiscount(discountId, fields) {
  return request(ENDPOINTS.vendorDiscountCorrection(discountId), { method: 'PATCH', body: fields });
}

/** PATCH /api/admin/expenses-vendors/vendor-notes/{id}/correction → { note } */
export function correctVendorNote(noteId, fields) {
  return request(ENDPOINTS.vendorNoteCorrection(noteId), { method: 'PATCH', body: fields });
}

/**
 * Laravel 422 `errors` ({ field: [message] }) as { formField: text }.
 * `fieldMap` maps backend field names to form field names; `messages` gives a
 * specific text per backend field (default: a generic one in the page's language).
 */
export function serverFieldErrors(error, fieldMap, messages = {}) {
  const errors = error instanceof ApiError && error.status === 422 ? error.body?.errors : null;
  if (!errors || typeof errors !== 'object') return {};
  const mapped = {};
  for (const [key, list] of Object.entries(errors)) {
    const field = fieldMap[key];
    if (!field || mapped[field]) continue;
    const text = Array.isArray(list) ? list.join(' ') : String(list ?? '');
    const pick = messages[key];
    mapped[field] = (typeof pick === 'function' ? pick(text) : pick) 
      || (pageLanguage() === 'en' ? 'This value is not accepted. Review it.' : 'القيمة غير مقبولة، راجعها');
  }
  return mapped;
}

/** GET /api/admin/categories → { categories, uncategorized_count, uncategorized_preview_products, total_products_count } */
export function fetchAdminCategories(options) {
  return request(ENDPOINTS.adminCategories, options);
}

/** POST /api/admin/categories { name, name_en?, is_active? } → { category } */
export function createAdminCategory(body) {
  return request(ENDPOINTS.adminCategories, { method: 'POST', body });
}

/** PUT /api/admin/categories/{id} { name, name_en?, is_active? } → { category } */
export function updateAdminCategory(categoryId, body) {
  return request(ENDPOINTS.adminCategory(categoryId), { method: 'PUT', body });
}

/** PUT /api/admin/categories/reorder { category_ids } → updated list payload */
export function reorderAdminCategories(categoryIds) {
  return request(ENDPOINTS.adminCategoriesReorder, { method: 'PUT', body: { category_ids: categoryIds } });
}

/** DELETE /api/admin/categories/{id} { target_category_id? } → { deleted_id, moved_products_count, target_category_id, products_stay_hidden } */
export function deleteAdminCategory(categoryId, body = {}) {
  return request(ENDPOINTS.adminCategory(categoryId), { method: 'DELETE', body });
}
