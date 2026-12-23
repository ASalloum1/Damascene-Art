// Copy and small helpers for the «طلباتي» list and order pages (#250 C).
import { formatNumber, orderStatus } from '../format.js';
import { resolveImageUrl } from '../../../utils/imageUrl.js';
import { countryName } from '../../../../../shared/countries.mjs';

export const ORDERS_COPY = {
  ar: {
    title: 'طلباتي',
    subtitle: 'كل ما طلبته من المتجر، من الأحدث إلى الأقدم.',
    orderNumber: 'رقم الطلب',
    date: 'التاريخ',
    deliveredOn: 'تاريخ التسليم',
    placedOn: 'تاريخ الطلب',
    products: 'المنتجات',
    status: 'الحالة',
    total: 'الإجمالي',
    details: 'التفاصيل',
    viewOrder: 'عرض الطلب',
    toCourierOnDelivery: 'للمندوب عند الاستلام',
    shippingCost: 'تكلفة الشحن',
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
    orderTotal: 'إجمالي الطلب',
    courierShipping: 'الشحن (للمندوب)',
    grandTotal: 'المبلغ الكلي',
    wrapping: 'التغليف',
    delivery: 'التوصيل والدفع',
    payment: 'الدفع',
    address: 'العنوان',
    quantity: (n) => `الكمية: ${n}`,
    returned: (n) => `مرتجع: ${n}`,
    unitPrice: 'للمنتج',
    stoppedTitle: (label) => `هذا الطلب ${label}`,
    stoppedText: 'لن تتقدم حالته بعد الآن.',
    stages: 'مراحل الطلب',
    resendInvoice: 'إعادة إرسال الفاتورة',
    sendingInvoice: 'جارٍ إرسال الفاتورة…',
    invoiceOnItsWay: 'فاتورة طلبك في طريقها إلى بريدك الإلكتروني',
  },
  en: {
    title: 'My orders',
    subtitle: 'Everything you ordered from the store, newest first.',
    orderNumber: 'Order',
    date: 'Date',
    deliveredOn: 'Delivered',
    placedOn: 'Ordered',
    products: 'Products',
    status: 'Status',
    total: 'Total',
    details: 'Details',
    viewOrder: 'View order',
    toCourierOnDelivery: 'to the courier on delivery',
    shippingCost: 'shipping cost',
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
    orderTotal: 'Order total',
    courierShipping: 'Shipping (to the courier)',
    grandTotal: 'Grand total',
    wrapping: 'Gift wrapping',
    delivery: 'Delivery and payment',
    payment: 'Payment',
    address: 'Address',
    quantity: (n) => `Quantity: ${n}`,
    returned: (n) => `Returned: ${n}`,
    unitPrice: 'each',
    stoppedTitle: (label) => `This order is ${label.toLowerCase()}`,
    stoppedText: 'Its status will not change any further.',
    stages: 'Order stages',
    resendInvoice: 'Send invoice again',
    sendingInvoice: 'Sending the invoice…',
    invoiceOnItsWay: 'Your order invoice is on its way to',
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

const ARABIC = /[\u0600-\u06FF]/;

/** Street, city and country; the Arabic comma only when the address itself is Arabic. */
export function addressLine(shipping, lang) {
  const parts = [shipping?.street, shipping?.city, countryName(shipping?.country, lang)].filter(Boolean);
  return parts.join(lang === 'ar' && parts.some((part) => ARABIC.test(part)) ? '، ' : ', ');
}

export function productName(line, lang) {
  return (lang === 'en' && line.product?.english_name) || line.product?.name || line.product_name;
}

/** A cart line's product name, or what stands for it once the product is deleted. */
export function cartLineName(line, lang) {
  return productName(line, lang) || (lang === 'en' ? 'Unavailable product' : 'منتج غير متوفر');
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
      name: productName(line, lang),
      image: line.product?.image ? resolveImageUrl(line.product.image) : null,
      category: typeof line.product?.category === 'string' ? line.product.category : line.product?.category?.name ?? '',
      count,
      sum,
      unit: count > 0 ? sum / count : sum,
      // Units a branch accepted back (#297): shown inside the order, never offered for return again.
      returnedOrdinals: line.returned_ordinals ?? [],
    };
  });
}

/** Show only the fees accepted at checkout on the receipt. */
export function receiptRows(order, lang) {
  const copy = ORDERS_COPY[lang];
  return [
    { key: 'subtotal', label: copy.subtotal, value: order.subtotal },
    Number(order.discount) > 0 ? { key: 'discount', label: copy.discount, value: -Number(order.discount) } : null,
    Number(order.shipping_cost) > 0 ? { key: 'shipping', label: copy.shipping, value: order.shipping_cost } : null,
    Number(order.wrapping_cost) > 0 ? { key: 'wrapping', label: copy.wrapping, value: order.wrapping_cost } : null,
  ].filter(Boolean);
}

/**
 * Abroad the store agrees on shipping and payment with the customer, so no courier collects money
 * and "cash on delivery" is only what checkout saved. An older order can have been paid in another
 * way, or have its shipping inside the total. The invoice has the same rule (OrderInvoiceMail).
 */
export function agreedWithStore(order) {
  return order.is_domestic === false && order.payment_method === 'cash_on_delivery' && !(Number(order.shipping_cost) > 0);
}

export const CURRENT_STATUSES = new Set(['new', 'processing', 'shipped']);
