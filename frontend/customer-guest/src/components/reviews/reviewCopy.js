// Shared copy and formatting for the review surfaces (product reviews, store rating,
// my reviews). Customer-facing copy: no em dashes.
import { AR_LOCALE } from '../../utils/locale.js';

export const DISCLOSURE = {
  // Verbatim owner wording (decision on #96).
  ar: 'التقييمات من زبائن استلموا طلباتهم فقط، ونراجع كل تقييم وننشر الإيجابي والسلبي على السواء',
  // Owner-approved translation (2026-12-10).
  en: 'Reviews come only from customers who received their orders. We check every review and publish the positive and the negative alike.',
};

export const HIDE_REASONS = {
  abuse: { ar: 'إساءة', en: 'Abusive language' },
  personal_data: { ar: 'بيانات شخصية', en: 'Personal data' },
  off_topic: { ar: 'خارج الموضوع', en: 'Off-topic' },
  spam: { ar: 'إعلان أو رسائل مزعجة', en: 'Ads or spam' },
  fake: { ar: 'تقييم مزيف', en: 'Fake review' },
};

export const STATUS_LABELS = {
  published: { ar: 'منشور', en: 'Published' },
  pending: { ar: 'بانتظار المراجعة', en: 'Waiting for review' },
  hidden: { ar: 'مخفي', en: 'Hidden' },
};

export const RATING_WORDS = {
  1: { ar: 'ضعيف', en: 'Poor' },
  2: { ar: 'مقبول', en: 'Fair' },
  3: { ar: 'جيد', en: 'Good' },
  4: { ar: 'جيد جداً', en: 'Very good' },
  5: { ar: 'ممتاز', en: 'Excellent' },
};

// The product page's own-review panel; sign-in and «تعديل التقييم» come back to it.
export const OWN_REVIEW_ID = 'your-review';

export function pick(english, pair) {
  return english ? pair.en : pair.ar;
}

export function formatNumber(english, value, options) {
  return new Intl.NumberFormat(english ? 'en' : AR_LOCALE, options).format(value);
}

export function formatAverage(english, value) {
  return formatNumber(english, value, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function formatDate(english, iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(english ? 'en-GB' : AR_LOCALE, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function reviewCountLabel(english, count) {
  if (english) return `${formatNumber(true, count)} ${count === 1 ? 'review' : 'reviews'}`;
  if (count === 0) return 'لا تقييمات';
  if (count === 1) return 'تقييم واحد';
  if (count === 2) return 'تقييمان';
  if (count <= 10) return `${formatNumber(false, count)} تقييمات`;
  return `${formatNumber(false, count)} تقييماً`;
}

export function starsLabel(english, rating) {
  return english
    ? `${formatNumber(true, rating, { maximumFractionDigits: 1 })} out of 5 stars`
    : `${formatNumber(false, rating, { maximumFractionDigits: 1 })} من 5 نجوم`;
}

export const COPY = {
  sectionTitle: { ar: 'تقييمات العملاء', en: 'Customer reviews' },
  formTitle: { ar: 'أضف تقييمك', en: 'Add your review' },
  yourReview: { ar: 'تقييمك', en: 'Your review' },
  yourRating: { ar: 'تقييمك بالنجوم', en: 'Your rating' },
  chooseStars: { ar: 'اختر عدد النجوم', en: 'Choose a star rating' },
  textLabel: { ar: 'رأيك في المنتج (اختياري)', en: 'Your thoughts on the product (optional)' },
  textPlaceholder: { ar: 'كيف وصلك المنتج؟ ما الذي أعجبك فيه أو لم يعجبك؟', en: 'How did the product arrive? What did you like or not like about it?' },
  submit: { ar: 'إرسال التقييم', en: 'Send review' },
  update: { ar: 'إرسال التعديل', en: 'Send changes' },
  sending: { ar: 'جارٍ الإرسال…', en: 'Sending…' },
  edit: { ar: 'تعديل تقييمك', en: 'Edit your review' },
  cancel: { ar: 'إلغاء', en: 'Cancel' },
  signIn: { ar: 'تسجيل الدخول', en: 'Sign in' },
  signedOut: { ar: 'سجّل دخولك لتقيّم هذا المنتج إن كنت استلمته.', en: 'Sign in to review this product if you have received it.' },
  notEligibleTitle: { ar: 'التقييم بعد الاستلام', en: 'Reviews open after delivery' },
  notEligible: { ar: 'يمكنك تقييم هذا المنتج بعد استلام طلب يحتويه.', en: 'You can review this product once you receive an order that includes it.' },
  pendingNote: {
    ar: 'نراجع تقييمك خلال {hours} ساعة، وإن لم نبتّ فيه خلال {days} أيام يُنشر تلقائياً. تعديله يعيده إلى المراجعة من جديد.',
    en: 'We check your review within {hours} hours. If we have not decided within {days} days, it is published automatically. Editing it sends it back for review.',
  },
  publishedNote: { ar: 'تقييمك منشور ويراه الزوار. تعديله يعيده إلى المراجعة.', en: 'Your review is published and visible to visitors. Editing it sends it back for review.' },
  hiddenNote: {
    ar: 'أخفينا تقييمك لهذا السبب: {reason}. لم نغيّر شيئاً من نصك، ويمكنك تعديله وإرساله من جديد.',
    en: 'We hid your review for this reason: {reason}. We did not change your text. You can edit it and send it again.',
  },
  sentTitle: { ar: 'وصلنا تقييمك، شكراً لك', en: 'Thank you, we received your review' },
  errorTitle: { ar: 'تعذّر إرسال تقييمك', en: 'Your review was not sent' },
  errorBody: { ar: 'تحقق من اتصالك وحاول مرة أخرى. ما كتبته باقٍ هنا.', en: 'Check your connection and try again. What you wrote is still here.' },
  retry: { ar: 'إعادة المحاولة', en: 'Try again' },
  ratingRequired: { ar: 'اختر عدد النجوم قبل الإرسال.', en: 'Choose a star rating before sending.' },
  storeReply: { ar: 'ردّ فن دمشقي', en: 'Reply from Damascene Art' },
  showReply: { ar: 'عرض ردّ المتجر', en: 'Show the store’s reply' },
  hideReply: { ar: 'إخفاء ردّ المتجر', en: 'Hide the store’s reply' },
  emptyTitle: { ar: 'لا تقييمات لهذا المنتج بعد', en: 'No reviews for this product yet' },
  emptyBody: { ar: 'أول تقييم يكتبه زبون استلم هذا المنتج.', en: 'The first review will come from a customer who received this product.' },
  noRatingsYet: { ar: 'لم تُقيَّم بعد', en: 'Not rated yet' },
  outOfFive: { ar: 'من 5', en: 'out of 5' },
  allStars: { ar: 'الكل', en: 'All' },
  starsN: { ar: '{n} نجوم', en: '{n} stars' },
  starOne: { ar: 'نجمة واحدة', en: '1 star' },
  starTwo: { ar: 'نجمتان', en: '2 stars' },
  writeReview: { ar: 'اكتب تقييمك', en: 'Write a review' },
  showingFiltered: { ar: 'تقييمات {stars} فقط', en: 'Only {stars} reviews' },
  noneForFilter: { ar: 'لا تقييمات بهذا العدد من النجوم.', en: 'No reviews with this many stars.' },
  clearFilter: { ar: 'عرض الكل', en: 'Show all' },
  listError: { ar: 'تعذّر تحميل التقييمات', en: 'The reviews could not be loaded' },
  listErrorBody: { ar: 'تحقق من اتصالك ثم أعد المحاولة.', en: 'Check your connection, then try again.' },
  ownError: { ar: 'تعذّر تحميل تقييمك.', en: 'Your review could not be loaded.' },
  productGone: { ar: 'هذا المنتج لم يعد متاحاً للتقييم.', en: 'This product can no longer be reviewed.' },
  checkFields: { ar: 'تحقّق من التقييم والنص ثم أعد المحاولة.', en: 'Check the rating and the text, then try again.' },
  tooManyTries: { ar: 'محاولات كثيرة، انتظر قليلاً ثم أعد المحاولة.', en: 'Too many attempts. Wait a moment, then try again.' },
  // A public review whose author has no name to show.
  anonymous: { ar: 'زبون', en: 'Customer' },
  // A hidden review without one of HIDE_REASONS (an older row).
  otherReason: { ar: 'مخالفة سياسة التقييمات', en: 'A breach of the review policy' },
};

export function fill(text, values) {
  return Object.entries(values).reduce((out, [key, value]) => out.replace(`{${key}}`, value), text);
}

export function starCountLabel(english, n) {
  if (n === 1) return pick(english, COPY.starOne);
  if (n === 2) return pick(english, COPY.starTwo);
  return fill(pick(english, COPY.starsN), { n: formatNumber(english, n) });
}
