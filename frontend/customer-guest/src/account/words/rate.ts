import type { Lang } from '../../lib/lang';

type Said = [ar: string, en: string];
/** A received order and the rating of the store's service. */
export const RATE = {
  ar: { ask: 'قيّم تعاملك مع المتجر', yours: 'تقييمك للمتجر', states: { published: 'منشور', pending: 'بانتظار المراجعة', hidden: 'مخفي' } as Record<string, string> },
  en: { ask: 'Rate the store', yours: 'Your store rating', states: { published: 'Published', pending: 'Waiting for review', hidden: 'Hidden' } as Record<string, string> },
} satisfies Record<Lang, unknown>;

/** What each number of stars means, and how the choice of stars is called. */
export const STAR_WORDS: Record<1 | 2 | 3 | 4 | 5, Said> = { 1: ['ضعيف', 'Poor'], 2: ['مقبول', 'Fair'], 3: ['جيد', 'Good'], 4: ['جيد جداً', 'Very good'], 5: ['ممتاز', 'Excellent'] };
export const YOUR_STARS: Said = ['تقييمك بالنجوم', 'Your rating'];

/** Why the store hid a review. `other` is for a reason that is not given. */
export const HIDDEN_REASONS: Record<string, Said> & { other: Said } = {
  abuse: ['إساءة', 'Abusive language'], personal_data: ['بيانات شخصية', 'Personal data'], off_topic: ['خارج الموضوع', 'Off-topic'],
  spam: ['إعلان أو رسائل مزعجة', 'Ads or spam'], fake: ['تقييم مزيف', 'Fake review'], other: ['مخالفة سياسة التقييمات', 'A breach of the review policy'],
};
/** What happens next with a review. */
export const REVIEW_NOTES = {
  published: ['تقييمك منشور ويراه الزوار. تعديله يعيده إلى المراجعة.', 'Your review is published and visible to visitors. Editing it sends it back for review.'] as Said,
  pending: (hours: number, days: number): Said => [`نراجع تقييمك خلال ${hours} ساعة، وإن لم نبتّ فيه خلال ${days} أيام يُنشر تلقائياً. تعديله يعيده إلى المراجعة من جديد.`, `We check your review within ${hours} hours. If we have not decided within ${days} days, it is published automatically. Editing it sends it back for review.`],
  hidden: (reason: Said): Said => [`أخفينا تقييمك لهذا السبب: «${reason[0]}». لم نغيّر شيئاً من نصك، ويمكنك تعديله وإرساله من جديد.`, `We hid your review for this reason: “${reason[1]}”. We did not change your text. You can edit it and send it again.`],
  /** A rating of the store is given once for an order and cannot be changed. */
  storePending: (hours: number, days: number): Said => [`نراجع تقييمك خلال ${hours} ساعة، وإن لم نبتّ فيه خلال ${days} أيام يُنشر تلقائياً.`, `We check your rating within ${hours} hours. If we have not decided within ${days} days, it is published automatically.`],
  storeHidden: (reason: Said): Said => [`أخفينا تقييمك لهذا السبب: «${reason[0]}». لم نغيّر شيئاً من نصك.`, `We hid your rating for this reason: “${reason[1]}”. We did not change your text.`],
};

/** The question about the store's service. {store} and {order} stand for the store's name and the order's number. */
export const STORE_QUESTION = {
  name: ['تقييم المتجر لهذا الطلب', 'Store rating for this order'],
  question: ['كيف كان تعاملك مع {store} في طلب {order}؟', 'How was your experience with {store} on order {order}?'],
  scope: ['تقييم لخدمتنا (التواصل والتغليف والتوصيل). المنتجات تُقيَّم من صفحاتها.', 'This rates our service (contact, packing, delivery). Products are reviewed on their own pages.'],
  already: ['تقييمك للمتجر في طلب {order}', 'Your store rating for order {order}'],
  notReceived: ['يمكنك تقييم المتجر بعد استلام الطلب. لم نسجّل استلام الطلب {order}.', 'You can rate the store once an order is received. Order {order} is not recorded as received.'],
  thanks: ['شكراً لك! وصلنا تقييمك وننشره بعد المراجعة.', 'Thank you! We received your rating and will publish it after review.'],
  note: ['كلمة سريعة', 'A quick note'],
  noteExample: ['ما الذي أعجبك، أو ما الذي نحسّنه؟', 'What did you like, or what should we improve?'],
  send: ['إرسال', 'Send'], sending: ['جارٍ الإرسال…', 'Sending…'], again: ['إعادة المحاولة', 'Try again'], later: ['ليس الآن', 'Not now'], close: ['إغلاق', 'Close'],
  fields: ['تحقّق من التقييم والنص ثم أعد المحاولة.', 'Check the rating and the text, then try again.'],
  closed: ['لا يمكن تقييم هذا الطلب، وربما قيّمته من قبل.', 'This order cannot be rated. You may have rated it already.'],
  failed: ['تعذّر إرسال تقييمك. أعد المحاولة.', 'Your rating was not sent. Try again.'],
} satisfies Record<string, Said>;

/** The same question on the small tag that floats on a page. It names no product: it is about the service. */
export const STORE_TAG = {
  question: ['كيف كانت خدمتنا؟', 'How was our service?'],
  scope: ['التواصل والتغليف والتوصيل. المنتجات تُقيَّم من صفحاتها.', 'Contact, packing and delivery. Products are reviewed on their own pages.'],
  note: ['كلمة سريعة، إن أحببت', 'A quick word, if you like'],
  order: ['طلب', 'Order'],
} satisfies Record<string, Said>;

/** A customer's own review of a product, on its page. */
export const PRODUCT_REVIEW = {
  write: ['اكتب رأيك', 'Write your review'],
  yours: ['تقييمك', 'Your review'],
  edit: ['تعديل تقييمك', 'Edit your review'],
  wait: ['لحظة…', 'One moment…'],
  guest: ['سجّل دخولك لتقيّم هذا المنتج إن كنت استلمته.', 'Sign in to review this product if you have received it.'],
  signIn: ['تسجيل الدخول', 'Sign in'],
  notReceived: ['يمكنك تقييم هذا المنتج بعد استلام طلب يحتويه.', 'You can review this product once you receive an order that includes it.'],
  loadError: ['تعذّر تحميل تقييمك.', 'Could not load your review.'],
  retry: ['إعادة المحاولة', 'Try again'],
  text: ['رأيك في المنتج', 'Your thoughts on the product'],
  textExample: ['كيف وصلك المنتج؟ ما الذي أعجبك فيه أو لم يعجبك؟', 'How did the product arrive? What did you like or not like about it?'],
  unrated: ['اختر عدد النجوم قبل الإرسال.', 'Choose a star rating before sending.'],
  thanks: ['شكراً لك! وصلنا تقييمك وننشره بعد المراجعة.', 'Thank you! We received your review and will publish it after a check.'],
  send: ['إرسال التقييم', 'Send review'], sendChange: ['إرسال التعديل', 'Send changes'], sending: ['جارٍ الإرسال…', 'Sending…'], cancel: ['إلغاء', 'Cancel'],
  gone: ['هذا المنتج لم يعد متاحاً للتقييم.', 'This product can no longer be reviewed.'],
  fields: ['تحقّق من التقييم والنص ثم أعد المحاولة.', 'Check the rating and the text, then try again.'],
  tooMany: ['محاولات كثيرة، انتظر قليلاً ثم أعد المحاولة.', 'Too many attempts. Wait a moment, then try again.'],
  failed: ['تعذّر إرسال تقييمك. تحقّق من اتصالك ثم أعد المحاولة. ما كتبته باقٍ هنا.', 'Your review was not sent. Check your connection and try again. What you wrote is still here.'],
} satisfies Record<string, Said>;
