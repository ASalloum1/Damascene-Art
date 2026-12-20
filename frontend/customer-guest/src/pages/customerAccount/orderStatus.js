// Order status labels, without React, so Node unit tests can import them: format.js pulls
// the preferences hook from frontend/shared, whose `react` import only Vite resolves.

/** Order statuses by the API's normalized key (ApiPresenter::normalizeOrderStatus). */
export const ORDER_STATUS = {
  new: { ar: 'جديد', en: 'New', tone: 'warning', step: 0 },
  processing: { ar: 'قيد التجهيز', en: 'Being prepared', tone: 'neutral', step: 1 },
  shipped: { ar: 'تم الشحن', en: 'Shipped', tone: 'neutral', step: 2 },
  completed: { ar: 'تم التسليم', en: 'Delivered', tone: 'success', step: 3 },
  cancelled: { ar: 'ملغي', en: 'Cancelled', tone: 'error', step: -1 },
  returned: { ar: 'مرتجع', en: 'Returned', tone: 'error', step: -1 },
  refused: { ar: 'مرفوض عند الاستلام', en: 'Refused at delivery', tone: 'error', step: -1 },
};

const RAW_STATUS = { pending: 'new', preparing: 'processing', delivered: 'completed', canceled: 'cancelled' };

/** The status entry for a normalized key or a raw cart status (orders/latest sends raw ones). */
export function orderStatus(status) {
  const key = String(status ?? '').trim().toLowerCase();
  return ORDER_STATUS[RAW_STATUS[key] ?? key] ?? ORDER_STATUS.new;
}
