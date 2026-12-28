import type { Lang } from '../../lib/lang';

// A new request is called here what "My orders" calls it: the customer never reads "awaiting approval" (owner, 27 Dec 2026).
export const SENT_COPY = {
  ar: {
    title: 'الطلبات المخصصة وطلبات الجملة',
    empty: 'لم ترسل طلباً مخصصاً أو طلب جملة بعد.',
    loadError: 'تعذّر تحميل طلباتك المخصصة وطلبات الجملة. حدّث الصفحة ثم أعد المحاولة.',
    agreedPrice: 'السعر المتفق عليه:',
    rejectedReason: 'سبب الرفض:',
    closedLine: 'تم إغلاق هذا الطلب. يسعدنا تواصلك معنا لأي استفسار.',
    closedContact: 'تواصل معنا',
    cancelLine: 'لإلغاء الطلب،',
    contactUs: 'تواصل معنا',
    cancelEnd: '',
    types: { custom: 'طلب مخصص', wholesale: 'طلب جملة', repair: 'ترميم' },
    box: 'صندوق موزاييك',
    statuses: { pending: 'وصلنا طلبك', processing: 'قيد التجهيز', shipped: 'تم الشحن', completed: 'تم التسليم', cancelled: 'ملغي', rejected: 'مرفوض', closed: 'مغلق' },
  },
  en: {
    title: 'Custom orders and wholesale requests',
    empty: 'You have not sent a custom order or wholesale request yet.',
    loadError: 'Could not load your custom orders and wholesale requests. Refresh the page and try again.',
    agreedPrice: 'Agreed price:',
    rejectedReason: 'Reason:',
    closedLine: "This request was closed. We're happy to help with any questions.",
    closedContact: 'Contact us',
    cancelLine: 'To cancel this request,',
    contactUs: 'contact us',
    cancelEnd: '.',
    types: { custom: 'Custom order', wholesale: 'Wholesale request', repair: 'Repair' },
    box: 'Mosaic box',
    statuses: { pending: 'We have your request', processing: 'Preparing', shipped: 'Shipped', completed: 'Delivered', cancelled: 'Cancelled', rejected: 'Rejected', closed: 'Closed' },
  },
} satisfies Record<Lang, unknown>;
