import type { ErrorWords } from '../lib/answer';
import type { Lang } from '../lib/lang';

export const CHECKOUT = {
  ar: {
    title: 'إتمام الطلب',
    empty: 'سلتك فارغة',
    emptyHow: 'أضف منتجاً إلى السلة قبل إتمام الطلب.',
    shop: 'تصفّح المتجر',
    maybePlaced: 'انقطع الاتصال بعد إرسال طلبك، وسلتك فارغة الآن. الأرجح أن الطلب وصل إلينا: تجده في طلباتي.',
    myOrders: 'طلباتي',
    kept: 'أبقينا ما كتبته هنا من قبل.',
    person: 'معلومات الشحن',
    fields: { first_name: 'الاسم الأول', last_name: 'اسم العائلة', phone: 'رقم الهاتف', note: 'ملاحظات على الطلب' },
    noteExample: 'مثلاً: اتصل بي قبل التوصيل…',
    address: 'عنوان التوصيل',
    addressesFailed: 'تعذّر تحميل العناوين',
    newAddress: 'إضافة عنوان جديد',
    saveAddress: 'حفظ العنوان',
    savingAddress: 'جارٍ الحفظ…',
    payment: 'طريقة الدفع',
    cash: 'تدفع ثمن طلبك نقداً عند وصوله إليك.',
    order: 'ملخص الطلب',
    orderFailed: 'تعذّر تحميل منتجات طلبك',
    products: 'منتجات الطلب',
    quantity: 'الكمية',
    each: 'للواحد',
    discount: 'الخصم',
    total: 'الإجمالي',
    unavailableProduct: 'منتج غير متوفر',
    review: 'راجع السعر الحالي لكل منتج قبل تأكيد الطلب.',
    accept: 'أوافق على الأسعار المحدثة قبل تأكيد الطلب',
    confirm: 'تأكيد الطلب',
    confirming: 'جارٍ تأكيد الطلب…',
    quantities: 'راجع الكميات',
    toCart: 'العودة للسلة',
    toCartQuantity: 'العودة للسلة واختيار الكمية',
  },
  en: {
    title: 'Checkout',
    empty: 'Your cart is empty',
    emptyHow: 'Add a product to your cart before checkout.',
    shop: 'Browse the shop',
    maybePlaced: 'The connection was lost after you sent your order, and your cart is empty now. Your order has most likely reached us: you find it in My orders.',
    myOrders: 'My orders',
    kept: 'We kept what you typed here before.',
    person: 'Shipping information',
    fields: { first_name: 'First name', last_name: 'Last name', phone: 'Phone number', note: 'Order notes' },
    noteExample: 'For example, call before delivery…',
    address: 'Delivery address',
    addressesFailed: 'Could not load your addresses',
    newAddress: 'Add a new address',
    saveAddress: 'Save address',
    savingAddress: 'Saving…',
    payment: 'Payment method',
    cash: 'Pay in cash when your order arrives.',
    order: 'Order summary',
    orderFailed: 'Could not load the products of your order',
    products: 'Order products',
    quantity: 'Quantity',
    each: 'each',
    discount: 'Discount',
    total: 'Total',
    unavailableProduct: 'Unavailable product',
    review: 'Review each product’s current price before confirming.',
    accept: 'I accept the updated prices before confirming my order',
    confirm: 'Confirm order',
    confirming: 'Confirming order…',
    quantities: 'Review quantities',
    toCart: 'Back to cart',
    toCartQuantity: 'Back to cart and choose a quantity',
  },
} satisfies Record<Lang, unknown>;

/** What stands in the way of the order, by what has to be put right. */
export const CHECKOUT_TROUBLES = {
  ar: {
    first_name: 'يرجى إدخال الاسم الأول', last_name: 'يرجى إدخال اسم العائلة', phone: 'يرجى إدخال رقم هاتف صحيح', note: 'الملاحظات غير صالحة',
    address: 'يرجى اختيار عنوان توصيل صالح', unsavedAddress: 'احفظ العنوان أولاً لتأكيد الطلب',
    prices: 'تغيّرت أسعار السلة. راجع الأسعار الحالية ووافق عليها قبل إتمام الطلب.', empty: 'سلتك فارغة، أضف منتجاً قبل إتمام الطلب.',
  },
  en: {
    first_name: 'Enter your first name.', last_name: 'Enter your last name.', phone: 'Enter a valid phone number.', note: 'Check the order notes.',
    address: 'Choose a valid delivery address.', unsavedAddress: 'Save the address first to confirm your order',
    prices: 'Cart prices have changed. Review and accept the current prices before checkout.', empty: 'Your cart is empty. Add a product before checkout.',
  },
} satisfies Record<Lang, unknown>;
export const CHECKOUT_ERRORS = {
  byField: { payment_method: ['طريقة الدفع غير متاحة، حدّث الصفحة ثم أعد المحاولة.', 'This payment method is unavailable. Refresh the page and try again.'] },
} satisfies ErrorWords;

/** What a customer is told about the most units of one product in an order. The words in brackets are the link. A limit of 1 can also be the last one we have: the server does not say which (ADR 0051), and neither does the hint. */
export const LIMIT = {
  ar: { hint: (most: number) => `تحتاج أكثر من ${most === 1 ? 'واحد' : `\u2068${most}\u2069`}؟ [تواصل معنا]`, over: (most: number) => `الحد الأقصى لهذا المنتج في الطلب الواحد هو \u2068${most}\u2069.`, less: 'خفّض الكمية أو [تواصل معنا]' },
  en: { hint: (most: number) => `Need more than ${most === 1 ? 'one' : `\u2068${most}\u2069`}? [Contact us]`, over: (most: number) => `The per-order limit for this product is \u2068${most}\u2069.`, less: 'Reduce it or [contact us]' },
} satisfies Record<Lang, unknown>;

export const PLACED = {
  ar: {
    title: 'تأكيد الطلب', thanks: 'شكراً لك! تم تأكيد طلبك', number: 'رقم الطلب',
    invoice: (email: string) => `فاتورة طلبك في طريقها إلى بريدك الإلكتروني \u2066${email}\u2069`,
    view: 'عرض الطلب', shop: 'متابعة التسوق', details: 'تفاصيل الطلب', products: 'منتجات الطلب', discount: 'الخصم', payment: 'طريقة الدفع', address: 'عنوان التوصيل', total: 'الإجمالي',
    none: 'لا يوجد طلب لعرضه', noneHow: 'تجد كل طلباتك في صفحة طلباتي.', myOrders: 'طلباتي',
  },
  en: {
    title: 'Order Confirmation', thanks: 'Thank you! Your order is confirmed', number: 'Order number',
    invoice: (email: string) => `Your order invoice is on its way to \u2066${email}\u2069`,
    view: 'View order', shop: 'Continue shopping', details: 'Order details', products: 'Order products', discount: 'Discount', payment: 'Payment method', address: 'Delivery address', total: 'Total',
    none: 'No order to display', noneHow: 'You can find your orders in My orders.', myOrders: 'My orders',
  },
} satisfies Record<Lang, unknown>;
