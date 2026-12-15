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
