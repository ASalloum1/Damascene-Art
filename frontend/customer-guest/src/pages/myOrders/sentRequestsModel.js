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

    // After the decision (owner, 12 Dec 2026; prototype round 3 at 98790447): the rejection
    // reason (69), the closed line (28) and, while an accepted request is prepared or shipped,
    // how to cancel it (68: only the admin cancels, so the customer asks through messages).
    rejectedReason: 'سبب الرفض:',
    closedLine: 'تم إغلاق هذا الطلب. يسعدنا تواصلك معنا لأي استفسار.',
    closedContact: 'تواصل معنا',
    cancelLine: 'لإلغاء الطلب،',
    contactUs: 'تواصل معنا',
    cancelEnd: '',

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
    // before the decision is «pending». «مغلق» is the owner's (decision 28). «ملغي» matches
    // the online orders' label on this page.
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

    rejectedReason: 'Reason:',
    closedLine: "This request was closed. We're happy to help with any questions.",
    closedContact: 'Contact us',
    cancelLine: 'To cancel this request,',
    contactUs: 'contact us',
    cancelEnd: '.',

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

/** Accepted and not yet delivered: the customer asks through messages to cancel (68). */
export const cancelsByMessage = (request) => ['processing', 'shipped'].includes(request?.customer_status);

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
