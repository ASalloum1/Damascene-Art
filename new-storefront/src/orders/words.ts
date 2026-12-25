import type { ErrorWords } from '../lib/answer';
import type { Lang } from '../lib/lang';

// The wording of the current site (orderCopy.js, shippingCopy.js, soldOutCopy.js, cartCopy.js, useOrders.js, ReturnRequest.jsx).

export const SHIPPING = {
  ar: {
    method: 'طريقة الشحن',
    standard: 'شحن عادي',
    notice: 'تدفع تكلفة الشحن للمندوب عند الاستلام، منفصلة عن ثمن المنتجات.',
    label: 'تكلفة الشحن',
    payment: 'تُدفع للمندوب عند الاستلام',
    abroad: 'سنتواصل معك لتحديد تكلفة الشحن وطريقة الدفع.',
  },
  en: {
    method: 'Shipping method',
    standard: 'Standard shipping',
    notice: 'Pay the courier for shipping on delivery, separately from the price of the products.',
    label: 'Shipping',
    payment: 'Pay the courier on delivery',
    abroad: 'We will contact you to set the shipping cost and payment method.',
  },
} satisfies Record<Lang, unknown>;

/** What a customer can do about sold-out products (owner, 23 Dec 2026). The words in brackets are the link. */
export const SOLD_OUT = {
  ar: {
    now: 'غير متوفر حالياً',
    section: 'منتجات غير متوفرة حالياً',
    inCart: 'هذا المنتج غير متوفر حالياً. احذفه من السلة لتأكيد الطلب.',
    one: { remove: 'لإتمام طلبك، أزله من السلة.', order: '[اطلبه على حدة] لنصنعه لك، وقد يستغرق ذلك شهراً.' },
    several: { remove: 'لإتمام طلبك، أزلها من السلة.', order: '[اطلبها على حدة] لنصنعها لك، وقد يستغرق ذلك شهراً.' },
    together: 'تريد منتجاتك كلها معاً؟ [تواصل معنا].',
  },
  en: {
    now: 'Currently unavailable',
    section: 'Products currently unavailable',
    inCart: 'This product is currently unavailable. Remove it from your cart to place your order.',
    one: { remove: 'Remove it from your cart to complete your order.', order: "[Order it separately] and we'll make it for you. This can take up to a month." },
    several: { remove: 'Remove them from your cart to complete your order.', order: "[Order them separately] and we'll make them for you. This can take up to a month." },
    together: 'Want everything together? [Contact us].',
  },
} satisfies Record<Lang, unknown>;

const gone: [string, string] = ['لم يعد هذا المنتج متاحاً.', 'This product is no longer available.'];
const lineGone: [string, string] = ['هذا المنتج لم يعد في سلتك، حدّث الصفحة.', 'This product is no longer in your cart. Refresh the page.'];
export const CART_CODES = {
  product_unavailable: gone,
  sold_out: ['هذا المنتج غير متوفر حالياً.', 'This product is currently unavailable.'],
  insufficient_stock: ['الكمية المطلوبة غير متوفرة حالياً.', 'The requested quantity is unavailable.'],
  cart_quantity_limit: ['تتجاوز هذه الكمية الحد المسموح لهذا المنتج في الطلب الواحد.', 'This exceeds the per-order limit for this product.'],
} satisfies ErrorWords['byCode'];
export const CART_ERRORS = {
  load: { byCode: CART_CODES, fallback: ['تعذّر تحميل السلة.', 'Could not load your cart.'] },
  add: { byCode: CART_CODES, byField: { count: ['اختر كمية صالحة.', 'Choose a valid quantity.'], product_id: gone }, fallback: ['لم يُضف المنتج. تحقق من الاتصال ثم حاول مجدداً.', 'The product was not added. Check your connection, then try again.'] },
  quantity: { byCode: CART_CODES, byField: { product_cart_id: lineGone }, byStatus: { 404: lineGone }, fallback: ['تعذّر تغيير الكمية.', 'Could not change the quantity.'] },
  remove: { byCode: CART_CODES, byField: { id: lineGone }, byStatus: { 404: lineGone }, fallback: ['تعذّرت إزالة المنتج من السلة.', 'Could not remove the product from your cart.'] },
  applyCoupon: {
    byCode: CART_CODES, byField: { code: ['أدخل رمز كوبون صالحاً.', 'Enter a valid coupon code.'] },
    byStatus: { 404: ['الكوبون غير صالح أو غير متاح لحسابك.', 'This coupon is invalid or unavailable for your account.'] }, fallback: ['تعذّر تطبيق الكوبون.', 'Could not apply the coupon.'],
  },
  removeCoupon: { byCode: CART_CODES, byStatus: { 404: ['لم نجد سلة مفتوحة لإزالة الكوبون منها، حدّث الصفحة.', 'There is no active cart to remove the coupon from. Refresh the page.'] }, fallback: ['تعذّرت إزالة الكوبون.', 'Could not remove the coupon.'] },
} satisfies Record<string, ErrorWords>;

const orderGone: [string, string] = ['لم نجد هذا الطلب في حسابك.', 'We could not find this order in your account.'];
export const INVOICE_ERRORS = {
  byCode: {
    invoice_resend_limit: ['بلغت الحد اليومي لإعادة إرسال فاتورة هذا الطلب. أعد المحاولة غداً.', 'You have reached today’s limit for sending the invoice of this order again. Try again tomorrow.'],
    order_cancelled: ['أُلغي هذا الطلب، فلا تُرسل فاتورته.', 'This order was cancelled, so its invoice is not sent.'],
  },
  byStatus: { 404: orderGone, '5xx': ['تعذّر إرسال الفاتورة. أعد المحاولة بعد قليل.', 'The invoice could not be sent. Try again shortly.'] },
} satisfies ErrorWords;
export const RETURN_ERRORS = {
  byField: {
    order: ['يتاح طلب الإرجاع بعد تسليم الطلب.', 'Returns are available after delivery.'],
    return_window: ['انتهت مهلة الإرجاع (3 أيام بعد التسليم) لهذا الطلب.', 'The 3-day return period for this order has ended.'],
  },
  byStatus: {
    404: orderGone,
    409: ['لهذا الطلب طلب إرجاع مفتوح بالفعل، حدّث الصفحة لمتابعته.', 'This order already has an open return request. Refresh the page to follow it.'],
    422: ['تعذّر قبول أحد المنتجات المختارة، حدّث الصفحة وأعد الاختيار.', 'A selected product could not be accepted. Refresh the page and choose again.'],
  },
  fallback: ['تعذّر إرسال الطلب. حدّث الصفحة ثم أعد المحاولة.', 'The request could not be sent. Refresh the page and try again.'],
} satisfies ErrorWords;

export const RETURN = {
  ar: {
    title: 'طلب إرجاع اختياري',
    intro: 'اختر المنتجات التي ترغب بمراجعتها في أحد الفروع. لا يؤكد هذا الطلب استلام المنتج أو ردّ المبلغ.',
    legend: 'اختر المنتجات وحدّد السبب لكل منتج',
    unit: (n: number, total: number) => `الوحدة ${n} من ${total}`,
    choose: (n: number, name: string) => `طلب إرجاع الوحدة ${n} من ${name}`,
    sending: 'جارٍ إرسال الطلب…',
    chooseReason: 'اختر السبب…',
    missingReason: 'حدّد سبب الإرجاع لهذه الوحدة.',
    reasonLabel: (n: number) => `سبب طلب الإرجاع للوحدة ${n}`,
    noteLabel: (n: number) => `ملاحظة الوحدة ${n}`,
    reasons: { customer_preference: 'رغبة العميل', store_error: 'خطأ من المتجر', arrival_damage: 'تلف عند الوصول' },
    submit: 'إرسال طلب الإرجاع',
    noneSelected: 'اختر منتجًا واحدًا على الأقل لطلب الإرجاع.',
    sent: (code: string) => `تم إرسال طلب الإرجاع. احتفظ بالمرجع ${code}.`,
    open: 'طلبك قيد المتابعة',
    last: 'آخر طلب إرجاع',
    reference: 'المرجع:',
    item: (n: number) => `الوحدة ${n}`,
    itemStatus: { promised: 'متاح للإحضار لاحقاً', received: 'تم استلامه', retained: 'أُغلقت المتابعة', rejected: 'لم يُقبل', pending: 'بانتظار مراجعة الفرع' } as Record<string, string>,
    ended: (date: string) => `انتهت مهلة الإرجاع (3 أيام) يوم ${date}.`,
  },
  en: {
    title: 'Optional return request',
    intro: 'Choose the products you would like a branch to review. This request does not confirm that a product is received or a refund is made.',
    legend: 'Choose the products and give a reason for each',
    unit: (n: number, total: number) => `Unit ${n} of ${total}`,
    choose: (n: number, name: string) => `Return unit ${n} of ${name}`,
    sending: 'Sending request…',
    chooseReason: 'Choose a reason…',
    missingReason: 'Choose a reason for returning this unit.',
    reasonLabel: (n: number) => `Return reason for unit ${n}`,
    noteLabel: (n: number) => `Note for unit ${n}`,
    reasons: { customer_preference: 'Personal preference', store_error: 'Store error', arrival_damage: 'Damaged on arrival' },
    submit: 'Send return request',
    noneSelected: 'Choose at least one product to return.',
    sent: (code: string) => `Return request sent. Keep reference ${code}.`,
    open: 'Your request is being handled',
    last: 'Latest return request',
    reference: 'Reference:',
    item: (n: number) => `unit ${n}`,
    itemStatus: { promised: 'To bring later', received: 'Received', retained: 'Follow-up closed', rejected: 'Not accepted', pending: 'Awaiting branch review' } as Record<string, string>,
    ended: (date: string) => `The 3-day return period ended on ${date}.`,
  },
} satisfies Record<Lang, unknown>;

/** Order statuses by the API's own key (ApiPresenter::normalizeOrderStatus). A step under 0 has left the way. */
export const ORDER_STATUS = {
  new: { ar: 'جديد', en: 'New', step: 0 },
  processing: { ar: 'قيد التجهيز', en: 'Being prepared', step: 1 },
  shipped: { ar: 'تم الشحن', en: 'Shipped', step: 2 },
  completed: { ar: 'تم التسليم', en: 'Delivered', step: 3 },
  cancelled: { ar: 'ملغي', en: 'Cancelled', step: -1 },
  returned: { ar: 'مرتجع', en: 'Returned', step: -1 },
  refused: { ar: 'مرفوض عند الاستلام', en: 'Refused at delivery', step: -1 },
};
export type OrderStatus = keyof typeof ORDER_STATUS;
