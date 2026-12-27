import { holdsPhone, holdsWords } from '../searchText.mjs';
import { siteParts } from '../staffDateTime.mjs';

const labels = {
  new: ['جديد', 'New'],
  processing: ['قيد التجهيز', 'Processing'],
  shipped: ['تم الشحن', 'Shipped'],
  completed: ['تم التسليم', 'Delivered'],
  cancelled: ['ملغي', 'Cancelled'],
  returned: ['مرتجع', 'Returned'],
  refused: ['مرفوض عند الاستلام', 'Refused at delivery'],
  reserved: ['للتجهيز', 'To prepare'],
  in_transit: ['بالطريق إلى الأونلاين', 'In transit'],
  received: ['مستلم لدى الأونلاين', 'Received online'],
  shortage: ['نقص قيد التحقق', 'Shortage under review'],
  replaced: ['تم اعتماد بديل', 'Replaced'],
  cancelled_shortage: ['ملغي، النقص قيد التحقق', 'Cancelled, shortage unresolved'],
  cancelled_at_source: ['أُعيد إلى المصدر', 'Returned to source'],
  cancelled_received: ['أُعيد إلى رصيد الأونلاين', 'Restocked online'],
};
export function label(t, key) {
  if (key === 'ready') return t('جاهز للشحن', 'Ready to ship');
  return labels[key] ? t(...labels[key]) : '—';
}

/** Whether a task still waits for the shop to prepare it. */
export const waits = (task) => task.status === 'reserved' && !task.order_cancelled;

export function contact(order) {
  return typeof order.customer === 'object' && order.customer
    ? order.customer
    : { name: order.customer || order.shipping?.recipient_name, email: order.email };
}

/** What an order can wait for while it is being prepared, beside its own states: the filter offers all three (#404). */
export const WAITS = ['ready', 'in_transit', 'shortage'];

/** The pieces of an order and where each stands. A piece that another source replaced is out of it. */
export function piecesOf(row) {
  return (row.items ?? []).flatMap((item) => item.allocations ?? item.pieces ?? []).filter((piece) => piece.status !== 'replaced');
}

const inPreparation = (row) => ['new', 'processing'].includes(row.status);

// The server says it to the online manager. The admin only reads, so there it follows from the pieces.
function isReady(row) {
  if (row.can_ship != null) return Boolean(row.can_ship && row.can_cancel);
  const pieces = piecesOf(row);
  return inPreparation(row) && pieces.length > 0 && pieces.every((piece) => piece.status === 'received');
}

/** The state that a list says: a task's own, and for an order that is being prepared the one its pieces are in. */
export function stateOf(row) {
  if (isReady(row)) return 'ready';
  if (!inPreparation(row)) return row.status;
  const pieces = new Set(piecesOf(row).map((piece) => piece.status));
  return ['shortage', 'in_transit'].find((state) => pieces.has(state)) ?? (pieces.has('received') ? 'processing' : row.status);
}

/** Whether a row belongs under the state that the filter asks for. An order can wait for two things at once. */
export function isInState(row, state) {
  return stateOf(row) === state || (WAITS.includes(state) && piecesOf(row).some((piece) => piece.status === state));
}

/** Where the pieces in one state are, each place once. */
export function placesOf(row, state) {
  return [...new Set(piecesOf(row).filter((piece) => piece.status === state).map((piece) => piece.source?.name).filter(Boolean))];
}

/** What a filter found a row for when the row's own state is another: a shortage comes first, though other pieces are on the way. */
export function foundFor(row, wanted) {
  return WAITS.includes(wanted) && stateOf(row) !== wanted && isInState(row, wanted) ? wanted : null;
}

/** Whether an order or a task has the typed words in its number, names, email or products, or the typed digits in a phone. */
export function matchesSearch(row, typed) {
  if (!typed?.trim()) return true;
  const { name, email, phone } = contact(row);
  return holdsWords([row.order_number, row.product_name, row.source_name, name, email, ...(row.items?.map((item) => item.product_name) ?? [])], typed)
    || holdsPhone([phone, row.shipping?.recipient_phone], typed);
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

/** Where a refused parcel goes back to. */
export function destinationName(destination, t) {
  return destination?.kind === 'online' ? t('المتجر الإلكتروني', 'Online Store') : destination?.name;
}
