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
  credit_card: ['بطاقة ائتمان', 'Credit card'],
  cash_on_delivery: ['دفع عند التسليم', 'Cash on delivery'],
  bank_transfer: ['تحويل بنكي', 'Bank transfer'],
  paypal: ['باي بال', 'PayPal'],
};
export function label(t, key) {
  return labels[key] ? t(...labels[key]) : '—';
}

export function contact(order) {
  return typeof order.customer === 'object' && order.customer
    ? order.customer
    : { name: order.customer || order.shipping?.recipient_name, email: order.email };
}

export function locationLabel(t, name) {
  if (name === 'المتجر الإلكتروني') return t(name, 'Online store');
  if (name === 'المستودع المركزي') return t(name, 'Central warehouse');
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
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return text.slice(0, 10);
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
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
