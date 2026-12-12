// PROTOTYPE ONLY (#244), round 2. Copy for the approved variant C with the owner's
// 11 Dec changes: one product-lines form for both request types, a product list with
// «أخرى», 2 of each product for a wholesale request, and the follow-up in «طلباتي».
// Layered over prototypeCopy.js, whose round-1 strings the unlisted A/B variants keep.
// Customer copy: «المنتج/المنتجات», never «القطعة/القطع»; no em dashes; 0-9 digits.

import { COPY } from './prototypeCopy.js';

const ROUND_2 = {
  ar: {
    typeSignedIn: 'يُرسل الطلب من حسابك، لذلك يحتاج إلى تسجيل الدخول. تجده بعد الإرسال في «طلباتي».',
    typeCardHint: 'اختر نوعاً للمتابعة',

    lineProduct: 'المنتج',
    lineProductChoose: 'اختر منتجاً',
    lineProductChange: 'تغيير',
    lineProductChanged: (name) => `المنتج المختار: ${name}`,
    lineOtherBody: 'منتج غير موجود في القائمة',
    lineDescribeCustom: 'صِف ما تحتاجه',
    lineDescribeCustomPlaceholder: 'مثلاً: المقاس، الألوان، النقشة، أين ستستخدمه',
    lineNoteWholesale: 'ملاحظة على هذا السطر',
    lineNoteWholesalePlaceholder: 'مثلاً: بلون نحاسي داكن',
    lineDescribeOtherPlaceholder: 'صِف المنتج الذي تريده: نوعه، مقاسه، ألوانه',
    lineChooseProduct: 'اختر منتجاً، أو اختر «أخرى» وصِف ما تريده',
    lineDescribeOther: 'صِف المنتج الذي تريده',
    lineWholesaleMin: (min) => `الحد الأدنى ${min} من هذا المنتج`,
    linesTotal: (total) => `مجموع الكميات: ${total}`,
    wholesaleMinNote: (min) => `اطلب ${min} على الأقل من كل منتج تختاره. يختلف الحد الأدنى للكمية حسب المنتج، وسيتواصل معك الفريق في أقرب وقت للاتفاق على التفاصيل.`,

    pickerTitle: 'اختر منتجاً',
    pickerClose: 'إغلاق',
    pickerSearch: 'ابحث في المنتجات',
    pickerEmpty: 'لا منتجات تطابق بحثك. اختر «أخرى» وصِف ما تريده.',
    pickerOtherHint: 'منتج غير موجود في القائمة، تصفه لنا بنفسك',
    pickerOnLine: (n) => `في السطر ${n}`,
    pickerSelected: 'المختار',
    price: (amount) => `${amount} $`,

    reviewLinesEmpty: 'لا منتجات',
    sendAsAccount: 'يُرسل الطلب من حسابك، ويظهر بعد الإرسال في «طلباتي» بحالة «بانتظار الموافقة».',

    sentStatusLabel: 'الحالة',
    statusPending: 'بانتظار الموافقة',
    sentInOrders: 'يظهر طلبك الآن في «طلباتي» بحالة «بانتظار الموافقة». يتواصل معك الفريق عبر رسائل الموقع أو على رقم هاتفك للاتفاق على التفاصيل، ثم يقبل الطلب أو يعتذر عنه.',
    goToOrders: 'عرض طلباتي',

    ordersBlockTag: 'نموذج أولي',
    ordersBlockTitle: 'الطلبات المخصصة وطلبات الجملة',
    ordersBlockHint: 'تظهر أولاً الطلبات المرسلة من هذه النافذة، ولا يصل شيء إلى الخادم.',
    ordersBlockEmpty: 'لم ترسل طلباً مخصصاً أو طلب جملة من هذه النافذة بعد.',
    ordersBlockAction: 'إرسال طلب',
    ordersSentOn: 'أُرسل في',
    ordersProducts: (count) => (count === 1 ? 'منتج واحد' : count === 2 ? 'منتجان' : `${count} منتجات`),

    variantCForm: 'النموذج المتدرّج',
    variantCOrders: 'طلباتي بعد الإرسال',

    // Round 3 (owner, 12 Dec 2026): what the customer sees after the decision.
    ordersExamplesHint: 'وتحتها أمثلة ثابتة لكل حالة بعد القرار.',
    statusLabels: {
      pending: 'بانتظار الموافقة',
      processing: 'قيد التجهيز',
      shipped: 'تم الشحن',
      completed: 'تم التسليم',
      rejected: 'مرفوض',
      closed: 'مغلق',
      cancelled: 'ملغي',
    },
    ordersAgreedPrice: (amount) => `السعر المتفق عليه: ${amount} $`,
    ordersRejectedReason: 'سبب الرفض:',
    ordersClosedLine: 'تم إغلاق هذا الطلب. يسعدنا تواصلك معنا لأي استفسار.',
    ordersClosedContact: 'تواصل معنا',
    ordersCancelLine: 'لإلغاء الطلب،',
    ordersContactUs: 'تواصل معنا',
    ordersCancelEnd: '',

    // Step 3 of the wholesale form (owner, 58).
    customizations: 'ملاحظات على الطلب',
    customizationOtherNote: 'ملاحظتك',
    customizationOtherPlaceholder: 'اكتب ما تريد أن يعرفه الفريق عن طلبك',
    customizationOtherRequired: 'اكتب ملاحظتك، أو ألغِ اختيار «أخرى»',
  },
  en: {
    typeSignedIn: 'The request is sent from your account, so you need to be signed in. After sending, you will find it in My Orders.',
    typeCardHint: 'Choose a type to continue',

    lineProduct: 'Product',
    lineProductChoose: 'Choose a product',
    lineProductChange: 'Change',
    lineProductChanged: (name) => `Chosen product: ${name}`,
    lineOtherBody: 'A product not in the list',
    lineDescribeCustom: 'Describe what you need',
    lineDescribeCustomPlaceholder: 'For example: size, colors, pattern, where you will use it',
    lineNoteWholesale: 'Note on this line',
    lineNoteWholesalePlaceholder: 'For example: dark copper finish',
    lineDescribeOtherPlaceholder: 'Describe the product you want: type, size, colors',
    lineChooseProduct: 'Choose a product, or choose Other and describe what you want',
    lineDescribeOther: 'Describe the product you want',
    lineWholesaleMin: (min) => `At least ${min} of this product`,
    linesTotal: (total) => `Total quantity: ${total}`,
    wholesaleMinNote: (min) => `Order at least ${min} of each product you choose. The minimum quantity depends on the product, and the team will contact you soon to agree the details.`,

    pickerTitle: 'Choose a product',
    pickerClose: 'Close',
    pickerSearch: 'Search products',
    pickerEmpty: 'No products match your search. Choose Other and describe what you want.',
    pickerOtherHint: 'A product not in the list, which you describe',
    pickerOnLine: (n) => `On line ${n}`,
    pickerSelected: 'Chosen',
    price: (amount) => `${amount} $`,

    reviewLinesEmpty: 'No products',
    sendAsAccount: 'The request is sent from your account and appears in My Orders as Awaiting approval.',

    sentStatusLabel: 'Status',
    statusPending: 'Awaiting approval',
    sentInOrders: 'Your request now appears in My Orders as Awaiting approval. The team will contact you through site messages or by phone to agree the details, then accept or decline the request.',
    goToOrders: 'View my orders',

    ordersBlockTag: 'Prototype',
    ordersBlockTitle: 'Custom orders and wholesale requests',
    ordersBlockHint: 'Requests sent from this browser tab come first. Nothing reaches the server.',
    ordersBlockEmpty: 'You have not sent a custom order or wholesale request from this tab yet.',
    ordersBlockAction: 'Send a request',
    ordersSentOn: 'Sent on',
    ordersProducts: (count) => (count === 1 ? '1 product' : `${count} products`),

    variantCForm: 'Stepped form',
    variantCOrders: 'My orders after sending',

    ordersExamplesHint: 'Below them, fixed examples of each state after the decision.',
    statusLabels: {
      pending: 'Awaiting approval',
      processing: 'Preparing',
      shipped: 'Shipped',
      completed: 'Delivered',
      rejected: 'Rejected',
      closed: 'Closed',
      cancelled: 'Cancelled',
    },
    ordersAgreedPrice: (amount) => `Agreed price: $${amount}`,
    ordersRejectedReason: 'Reason:',
    ordersClosedLine: "This request was closed. We're happy to help with any questions.",
    ordersClosedContact: 'Contact us',
    ordersCancelLine: 'To cancel this request,',
    ordersContactUs: 'contact us',
    ordersCancelEnd: '.',

    customizations: 'Notes on the order',
    customizationOtherNote: 'Your note',
    customizationOtherPlaceholder: 'Write what you want the team to know about your request',
    customizationOtherRequired: 'Write your note, or untick Other',
  },
};

const MERGED = {
  ar: { ...COPY.ar, ...ROUND_2.ar, customType: 'طلب مخصص', wholesaleType: 'طلب جملة' },
  en: {
    ...COPY.en,
    ...ROUND_2.en,
    customType: 'Custom order',
    wholesaleType: 'Wholesale request',
    customTitle: 'Custom order',
    wholesaleTitle: 'Wholesale request',
    sendCustom: 'Send custom order',
  },
};

export const requestCopyFor = (english) => (english ? MERGED.en : MERGED.ar);
