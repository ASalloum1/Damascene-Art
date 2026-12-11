// Copy and small helpers shared by the «طلباتي» variants B and C (#250).
import { PAYMENT_METHOD, SHIPPING_TYPE, formatNumber, orderStatus } from '../format.js';
import { resolveImageUrl } from '../../../utils/imageUrl.js';

export const ORDERS_COPY = {
  ar: {
    title: 'طلباتي',
    subtitle: 'كل ما طلبته من المتجر، من الأحدث إلى الأقدم.',
    orderNumber: 'رقم الطلب',
    date: 'التاريخ',
    products: 'المنتجات',
    status: 'الحالة',
    total: 'الإجمالي',
    details: 'التفاصيل',
    viewOrder: 'عرض الطلب',
    back: 'العودة إلى الطلبات',
    order: 'الطلب',
    current: 'طلبات جارية',
    past: 'طلبات سابقة',
    noCurrent: 'لا طلبات جارية الآن.',
    emptyTitle: 'لا طلبات بعد',
    emptyText: 'حين تطلب من المتجر، تجد طلباتك هنا مع حالتها وتفاصيلها.',
    emptyAction: 'تصفّح المتجر',
    errorTitle: 'تعذّر تحميل طلباتك',
    errorText: 'تحقّق من اتصالك ثم أعد المحاولة.',
    retry: 'إعادة المحاولة',
    detailErrorTitle: 'تعذّر تحميل تفاصيل الطلب',
    missingTitle: 'لم نجد هذا الطلب',
    missingText: 'ربما حُذف أو لا يخص حسابك.',
    loading: 'جارٍ تحميل الطلبات…',
    loadingOrder: 'جارٍ تحميل الطلب…',
    summary: 'الملخص',
    subtotal: 'المجموع',
    discount: 'الخصم',
    shipping: 'الشحن',
    wrapping: 'التغليف',
    delivery: 'التوصيل والدفع',
    payment: 'الدفع',
    shippingType: 'طريقة الشحن',
    address: 'العنوان',
    quantity: (n) => `الكمية: ${n}`,
    unitPrice: (price) => `${price} للمنتج`,
    unavailable: 'منتج لم يعد متوفراً',
    stoppedTitle: (label) => `هذا الطلب ${label}`,
    stoppedText: 'لن تتقدم حالته بعد الآن.',
    stages: 'مراحل الطلب',
    requests: 'الطلبات المخصصة وطلبات الجملة',
    requestsTag: 'مكان محجوز لـ #261: أمثلة للعرض',
    requestsHint: 'هنا تظهر الطلبات المخصصة وطلبات الجملة مع نوعها وحالتها حين يضيفها #261. البطاقتان أدناه مثالان فقط.',
    requestTypes: { special_order: 'طلب مخصص', wholesale: 'طلب جملة' },
    requestStatuses: { pending: 'بانتظار الموافقة', processing: 'قيد التجهيز' },
    sentOn: 'أُرسل في',
    viewRequest: 'عرض الطلب',
  },
  en: {
    title: 'My orders',
    subtitle: 'Everything you ordered from the store, newest first.',
    orderNumber: 'Order',
    date: 'Date',
    products: 'Products',
    status: 'Status',
    total: 'Total',
    details: 'Details',
    viewOrder: 'View order',
    back: 'Back to orders',
    order: 'Order',
    current: 'Current orders',
    past: 'Past orders',
    noCurrent: 'No orders in progress right now.',
    emptyTitle: 'No orders yet',
    emptyText: 'When you order from the store, your orders appear here with their status and details.',
    emptyAction: 'Browse the shop',
    errorTitle: 'Your orders could not be loaded',
    errorText: 'Check your connection, then try again.',
    retry: 'Try again',
    detailErrorTitle: 'This order could not be loaded',
    missingTitle: 'We could not find this order',
    missingText: 'It may have been removed or belong to another account.',
    loading: 'Loading orders…',
    loadingOrder: 'Loading the order…',
    summary: 'Summary',
    subtotal: 'Subtotal',
    discount: 'Discount',
    shipping: 'Shipping',
    wrapping: 'Gift wrapping',
    delivery: 'Delivery and payment',
    payment: 'Payment',
    shippingType: 'Shipping method',
    address: 'Address',
    quantity: (n) => `Quantity: ${n}`,
    unitPrice: (price) => `${price} each`,
    unavailable: 'Product no longer available',
    stoppedTitle: (label) => `This order is ${label.toLowerCase()}`,
    stoppedText: 'Its status will not change any further.',
    stages: 'Order stages',
    requests: 'Custom orders and wholesale requests',
    requestsTag: 'Reserved for #261: examples',
    requestsHint: 'Custom orders and wholesale requests appear here with their type and status once #261 adds them. The two cards below are examples only.',
    requestTypes: { special_order: 'Custom order', wholesale: 'Wholesale request' },
    requestStatuses: { pending: 'Awaiting approval', processing: 'Being prepared' },
    sentOn: 'Sent on',
    viewRequest: 'View request',
  },
};

/** "1 product" / "3 products" (Arabic: منتج، منتجان، 3 منتجات، 11 منتجًا). */
export function productCount(count, lang) {
  const n = Number(count) || 0;
  if (lang === 'en') return `${formatNumber(n, lang)} ${n === 1 ? 'product' : 'products'}`;
  if (n === 1) return 'منتج واحد';
  if (n === 2) return 'منتجان';
  if (n >= 3 && n <= 10) return `${formatNumber(n, lang)} منتجات`;
  return `${formatNumber(n, lang)} منتجًا`;
}

/** "1 order" / "5 orders" (Arabic: طلب، طلبان، 5 طلبات، 11 طلبًا). */
export function orderCount(count, lang) {
  const n = Number(count) || 0;
  if (lang === 'en') return `${formatNumber(n, lang)} ${n === 1 ? 'order' : 'orders'}`;
  if (n === 1) return 'طلب واحد';
  if (n === 2) return 'طلبان';
  if (n >= 3 && n <= 10) return `${formatNumber(n, lang)} طلبات`;
  return `${formatNumber(n, lang)} طلبًا`;
}

export function statusOf(order, lang) {
  const status = orderStatus(order?.status);
  return { ...status, label: status[lang] };
}

export function paymentLabel(order, lang) {
  return PAYMENT_METHOD[order?.payment_method]?.[lang] ?? order?.payment_method_label ?? '';
}

export function shippingLabel(shipping, lang) {
  return SHIPPING_TYPE[shipping?.shipping_type]?.[lang] ?? shipping?.shipping_type_label ?? '';
}

const ARABIC = /[\u0600-\u06FF]/;

/** Street, city and country; the Arabic comma only when the address itself is Arabic. */
export function addressLine(shipping, lang) {
  const parts = [shipping?.street, shipping?.city, shipping?.country].filter(Boolean);
  return parts.join(lang === 'ar' && parts.some((part) => ARABIC.test(part)) ? '، ' : ', ');
}

/** The order's lines as { id, name, image, category, count, sum, unit }. */
export function orderLines(order, lang) {
  return (order?.product_carts ?? []).map((line) => {
    const count = Number(line.count) || 0;
    const sum = Number(line.sum_price) || 0;
    return {
      id: line.id,
      productCartId: line.id,
      productId: line.product?.product_id ?? line.product?.id ?? line.product_id,
      name: line.product?.name || ORDERS_COPY[lang].unavailable,
      image: line.product?.image ? resolveImageUrl(line.product.image) : null,
      category: typeof line.product?.category === 'string' ? line.product.category : line.product?.category?.name ?? '',
      count,
      sum,
      unit: count > 0 ? sum / count : sum,
    };
  });
}

/** The receipt rows: subtotal, discount and wrapping only when there are any. */
export function receiptRows(order, lang) {
  const copy = ORDERS_COPY[lang];
  return [
    { key: 'subtotal', label: copy.subtotal, value: order.subtotal },
    Number(order.discount) > 0 ? { key: 'discount', label: copy.discount, value: -Number(order.discount) } : null,
    { key: 'shipping', label: copy.shipping, value: order.shipping_cost },
    Number(order.wrapping_cost) > 0 ? { key: 'wrapping', label: copy.wrapping, value: order.wrapping_cost } : null,
  ].filter(Boolean);
}

export const CURRENT_STATUSES = new Set(['new', 'processing', 'shipped']);
