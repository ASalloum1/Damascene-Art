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
  const wrapping = order.wrapping_fee ?? { gift: 30, wooden_box: 20 }[order.shipping?.wrapping_type] ?? 0;
  const subtotal = order.item_total ?? order.subtotal - (order.discount ?? 0);
  const amount = Math.round((Number(subtotal) + Number(wrapping)) * 100) / 100;
  const gross = order.items.reduce((sum, item) => sum + Number(item.line_total ?? item.price), 0);
  return {
    ...order,
    discount: order.discount ?? Math.max(0, gross - subtotal),
    wrapping_fee: wrapping,
    amount,
    total: amount,
  };
}
