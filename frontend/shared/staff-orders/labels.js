import { siteParts } from '../staffDateTime.mjs';

const labels = {
  new: ['جديد', 'New'],
  processing: ['قيد التجهيز', 'Processing'],
  shipped: ['تم الشحن', 'Shipped'],
  completed: ['تم التسليم', 'Delivered'],
  cancelled: ['ملغي', 'Cancelled'],
  returned: ['مرتجع', 'Returned'],
  refused: ['مرفوض عند الاستلام', 'Refused at delivery'],
  reserved: ['محجوز في المصدر', 'Reserved at source'],
  in_transit: ['بالطريق إلى الأونلاين', 'In transit'],
  received: ['مستلم لدى الأونلاين', 'Received online'],
  shortage: ['نقص قيد التحقق', 'Shortage under review'],
  replaced: ['تم اعتماد بديل', 'Replaced'],
  cancelled_shortage: ['ملغي، النقص قيد التحقق', 'Cancelled, shortage unresolved'],
  cancelled_at_source: ['أُعيد إلى المصدر', 'Returned to source'],
  cancelled_received: ['أُعيد إلى رصيد الأونلاين', 'Restocked online'],
};
export function label(t, key) {
  return labels[key] ? t(...labels[key]) : '—';
}

export function contact(order) {
  return typeof order.customer === 'object' && order.customer
    ? order.customer
    : { name: order.customer || order.shipping?.recipient_name, email: order.email };
}

// One form for typed words and a record's words: no vowel marks, one alef, yeh and teh, digits 0-9.
function plain(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[\u0660-\u0669]/g, (digit) => digit.charCodeAt(0) - 0x660);
}

function phoneDigits(text) {
  return plain(text).replace(/\D/g, '').replace(/^(00)?963/, '0');
}

/** Whether an order or a task has the typed text in its number, names, email, products or phone. */
export function matchesSearch(row, typed) {
  const text = plain(typed).trim();
  if (!text) return true;
  const { name, email, phone } = contact(row);
  const words = [row.order_number, row.product_name, row.source_name, name, email, ...(row.items?.map((item) => item.product_name) ?? [])];
  if (plain(words.join(' ')).includes(text)) return true;
  // A phone is typed with or without spaces and the country code. Fewer than 4 digits say nothing.
  if (!/^[\d\s()+-]+$/.test(text)) return false;
  const digits = phoneDigits(text);
  return digits.length >= 4 && [phone, row.shipping?.recipient_phone].some((number) => phoneDigits(number).includes(digits));
}

export function locationLabel(t, name) {
  if (name === 'المتجر الإلكتروني') return t(name, 'Online Store');
  if (name === 'المستودع المركزي') return t(name, 'Central Warehouse');
  if (name === 'متعدد') return t(name, 'Multiple stores');
  return name;
}

// The staff endpoints still include delivery in their total. Keep the line
// amounts after coupons and any wrapping, matching BackofficeService::wrappingCost.
export function merchandiseOrder(order) {
  const wrapping = order.wrapping_fee;
  const subtotal = order.item_total ?? order.subtotal - (order.discount ?? 0);
  const amount = wrapping == null ? null : Math.round((Number(subtotal) + Number(wrapping)) * 100) / 100;
  const gross = order.items.reduce((sum, item) => sum + Number(item.line_total ?? item.price), 0);
  return {
    ...order,
    discount: order.discount ?? Math.max(0, gross - subtotal),
    wrapping_fee: wrapping,
    amount,
    total: amount,
  };
}

export function toIsoDay(raw) {
  if (!raw) return '';
  const text = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const parts = siteParts(raw);
  return parts ? `${parts.year}-${parts.month}-${parts.day}` : text.slice(0, 10);
}

export function matchesDateFilter(rawDate, query, defaultMode = '') {
  const mode = query.dateMode || defaultMode;
  if (!mode || mode === 'all') return true;
  const day = toIsoDay(rawDate);
  if (!day) return false;
  if (mode === 'today') return day === toIsoDay(new Date());
  if (mode === 'this_month') return day.slice(0, 7) === toIsoDay(new Date()).slice(0, 7);
  if (mode === 'day') return !query.dateDay || day === query.dateDay;
  if (mode === 'month') return !query.dateMonth || day.slice(0, 7) === query.dateMonth;
  if (mode === 'range') {
    if (query.dateFrom && day < query.dateFrom) return false;
    if (query.dateTo && day > query.dateTo) return false;
    return true;
  }
  return true;
}

export function selectedRecord(rows, query, role) {
  const requested = query.open || (role === 'task' ? query.allocationId : query.orderId);
  // `?open=refuse` (or `delivery`) opens the first shipped order, as the approved prototype did.
  if (['refuse', 'delivery'].includes(requested)) return rows.find((row) => row.status === 'shipped');
  if (requested) return rows.find((row) => String(row.id) === String(requested));
  if (role === 'online' && query.allocationId) {
    return rows.find((row) =>
      row.items.some((item) => item.allocations?.some((a) => String(a.id) === String(query.allocationId))),
    );
  }
}
