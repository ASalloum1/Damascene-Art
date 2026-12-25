import type { Lang } from '../../lib/lang';

// The wording of the current site (sentRequestsModel.js), unchanged.
export const SENT_COPY = {
  ar: {
    blockTitle: 'الطلبات المخصصة وطلبات الجملة',
    empty: 'لم ترسل طلباً مخصصاً أو طلب جملة بعد.',
    loadError: 'تعذّر تحميل طلباتك المخصصة وطلبات الجملة. حدّث الصفحة ثم أعد المحاولة.',
    agreedPriceInline: 'السعر المتفق عليه:',
    rejectedReason: 'سبب الرفض:',
    closedLine: 'تم إغلاق هذا الطلب. يسعدنا تواصلك معنا لأي استفسار.',
    closedContact: 'تواصل معنا',
    cancelLine: 'لإلغاء الطلب،',
    contactUs: 'تواصل معنا',
    cancelEnd: '',
    types: { custom: 'طلب مخصص', wholesale: 'طلب جملة' },
    statuses: { pending: 'بانتظار الموافقة', processing: 'قيد التجهيز', shipped: 'تم الشحن', completed: 'تم التسليم', cancelled: 'ملغي', rejected: 'مرفوض', closed: 'مغلق' },
  },
  en: {
    blockTitle: 'Custom orders and wholesale requests',
    empty: 'You have not sent a custom order or wholesale request yet.',
    loadError: 'Could not load your custom orders and wholesale requests. Refresh the page and try again.',
    agreedPriceInline: 'Agreed price:',
    rejectedReason: 'Reason:',
    closedLine: "This request was closed. We're happy to help with any questions.",
    closedContact: 'Contact us',
    cancelLine: 'To cancel this request,',
    contactUs: 'contact us',
    cancelEnd: '.',
    types: { custom: 'Custom order', wholesale: 'Wholesale request' },
    statuses: { pending: 'Awaiting approval', processing: 'Preparing', shipped: 'Shipped', completed: 'Delivered', cancelled: 'Cancelled', rejected: 'Rejected', closed: 'Closed' },
  },
} satisfies Record<Lang, unknown>;
