// Custom orders and wholesale requests in «طلباتي» (#261, spec #245), ported from the
// approved prototype block (#244 design C, `/orders?variant=C` at 59788eac). Arabic first,
// English when the customer chose it; 0-9 digits in both (#57). Customer copy says
// «المنتجات», never «القطع», and uses no em dashes.

const COPY = {
  ar: {
    blockTitle: 'الطلبات المخصصة وطلبات الجملة',
    empty: 'لم ترسل طلباً مخصصاً أو طلب جملة بعد.',
    sendRequest: 'إرسال طلب',
    loadError: 'تعذّر تحميل طلباتك المخصصة وطلبات الجملة. حدّث الصفحة وحاول مرة أخرى.',
    sentOn: 'أُرسل في',
    products: (count) => {
      if (count === 1) return 'منتج واحد';
      if (count === 2) return 'منتجان';
      return count >= 3 && count <= 10 ? `${count} منتجات` : `${count} منتجاً`;
    },
    agreedPrice: 'السعر المتفق عليه',
    agreedPriceInline: (amount) => `السعر المتفق عليه: ${amount}`,
    viewDetails: 'عرض التفاصيل',
    viewDetailsOf: (label) => `عرض تفاصيل ${label}`,

    budget: 'الميزانية التقريبية',
    productsList: 'المنتجات',
    other: 'أخرى',
    quantity: (count) => `الكمية: ${count}`,
    photo: 'الصورة المرجعية',
    status: 'الحالة',
    back: 'العودة إلى الطلبات',
    notFound: 'الطلب غير موجود.',
    detailsError: 'تعذّر تحميل تفاصيل الطلب. حاول مرة أخرى.',

    types: { custom: 'طلب مخصص', wholesale: 'طلب جملة' },
    // What the customer sees (SpecialOrderStatus::forCustomer): every follow-up stage
    // before the decision is «pending». «مغلق» is the coordinator's assumption until the
    // owner answers (#261). «ملغي» matches the online orders' label on this page.
    statuses: {
      pending: 'بانتظار الموافقة',
      processing: 'قيد التجهيز',
      shipped: 'تم الشحن',
      completed: 'تم التسليم',
      cancelled: 'ملغي',
      rejected: 'مرفوض',
      closed: 'مغلق',
    },
  },
  en: {
    blockTitle: 'Custom orders and wholesale requests',
    empty: 'You have not sent a custom order or wholesale request yet.',
    sendRequest: 'Send a request',
    loadError: 'Your custom orders and wholesale requests could not be loaded. Refresh the page and try again.',
    sentOn: 'Sent on',
    products: (count) => (count === 1 ? '1 product' : `${count} products`),
    agreedPrice: 'Agreed price',
    agreedPriceInline: (amount) => `Agreed price: ${amount}`,
    viewDetails: 'View details',
    viewDetailsOf: (label) => `View details of ${label}`,

    budget: 'Approximate budget',
    productsList: 'Products',
    other: 'Other',
    quantity: (count) => `Quantity: ${count}`,
    photo: 'Reference photo',
    status: 'Status',
    back: 'Back to orders',
    notFound: 'This request was not found.',
    detailsError: 'The request details could not be loaded. Try again.',

    types: { custom: 'Custom order', wholesale: 'Wholesale request' },
    statuses: {
      pending: 'Awaiting approval',
      processing: 'Preparing',
      shipped: 'Shipped',
      completed: 'Delivered',
      cancelled: 'Cancelled',
      rejected: 'Rejected',
      closed: 'Closed',
    },
  },
};

export const sentRequestsCopyFor = (english) => (english ? COPY.en : COPY.ar);

// Badge variants follow the online orders' on this page; «مغلق» is neutral grey, apart
// from «مرفوض» (#258's board, owner decision 11 Dec 2026).
const STATUS_VARIANTS = {
  pending: 'warning',
  processing: 'neutral',
  shipped: 'neutral',
  completed: 'success',
  cancelled: 'error',
  rejected: 'error',
  closed: 'neutral',
};

export function requestStatus(request, t) {
  const status = request?.customer_status ?? 'pending';
  return {
    label: t.statuses[status] ?? t.statuses.pending,
    variant: STATUS_VARIANTS[status] ?? 'warning',
  };
}

export function requestLabel(request, t) {
  return `${t.types[request?.type] ?? t.types.custom} #${request?.id}`;
}

export function formatAmount(value) {
  const amount = Number(value);
  if (value === null || value === undefined || Number.isNaN(amount)) return '';
  return `${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} $`;
}

export function formatSentDate(iso, english) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(english ? 'en-GB' : 'ar-SY-u-nu-latn', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

/** A line's product name: the catalog product, its name when sent, or «أخرى». */
export function lineName(line, t) {
  return line?.product?.name ?? line?.product_name ?? t.other;
}
