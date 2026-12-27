// Review moderation policy (#96 owner decisions) shared by the admin and the
// online-manager review screens: hide reasons, the decision window, and their copy
// in both languages. The reply limit and the auto-publish period come from the
// server with the review list (reviewRulesContext.js).

import { countWords } from '../countWords.mjs';
import { STORE_NAME } from '../storeBrand.mjs';
import { dateTimeText } from '../staffDateTime.mjs';

const HOUR = 3600000;

/** Hiding needs one of these reasons, the same for every rating. */
export const HIDE_REASONS = ['abuse', 'personal_data', 'off_topic', 'spam', 'fake'];

const REASON_COPY = {
  abuse: {
    ar: ['إساءة', 'شتائم أو تهديد أو تحقير لشخص أو فئة.'],
    en: ['Abuse', 'Insults, threats or contempt towards a person or group.'],
  },
  personal_data: {
    ar: ['بيانات شخصية', 'رقم هاتف أو عنوان أو اسم كامل لشخص آخر.'],
    en: ['Personal data', 'A phone number, address or full name of someone else.'],
  },
  off_topic: {
    ar: ['خارج الموضوع', 'لا يتحدث عن المنتج أو عن تجربة الشراء.'],
    en: ['Off-topic', 'Not about the product or the shopping experience.'],
  },
  spam: {
    ar: ['إعلان أو رسائل مزعجة', 'روابط أو ترويج لمتجر أو خدمة أخرى.'],
    en: ['Ads or spam', 'Links, or promotion of another shop or service.'],
  },
  fake: {
    ar: ['تقييم مزيف', 'لم يشترِ صاحبه المنتج أو كُتب لرفع التقييم أو خفضه.'],
    en: ['Fake review', 'Not from a buyer, or written to push the rating up or down.'],
  },
};

export const reasonLabel = (reason, english) => REASON_COPY[reason]?.[english ? 'en' : 'ar'][0] ?? reason ?? '';
export const reasonHint = (reason, english) => REASON_COPY[reason]?.[english ? 'en' : 'ar'][1] ?? '';

const COPY = {
  ar: {
    status: { published: 'منشور', pending: 'بانتظار القرار', rejected: 'مخفي' },
    autoPublished: 'نُشر تلقائياً',
    autoPublishedHint: (days) => `لم يُتخذ قرار خلال ${countWords('day', days, 'ar', { afterPreposition: true })} فنُشر تلقائياً`,
    overdue: (late) => `متأخر ${late}`,
    dueIn: (left) => `القرار خلال ${left}`,
    dueHint: 'مهلة القرار',
    autoIn: (left) => `يُنشر تلقائياً بعد ${left}`,
    edited: 'عدّله العميل',
    editedHint: 'عاد إلى الانتظار وبدأت مهلة جديدة',
    storeExperience: 'تجربة المتجر',
    unknownCustomer: 'عميل غير محدد',
    deletedProduct: 'منتج محذوف',
    publish: 'نشر',
    hide: 'إخفاء',
    publishOf: (name) => `نشر تقييم ${name}`,
    hideOf: (name) => `إخفاء تقييم ${name}`,
    hideReasonLegend: 'سبب الإخفاء',
    hiddenBecause: (reason) => `مخفي: ${reason}`,
    publicReply: 'رد علني',
    publicReplyTitle: 'رد المتجر',
    publicReplyHint: 'يظهر للجميع تحت التقييم في صفحة المتجر. الرد بالبريد يبقى خاصاً بالعميل.',
    publicReplyPendingHint: 'التقييم لم يُنشر بعد، فيظهر الرد للزوار حين يُنشر.',
    publicReplyHiddenHint: 'التقييم مخفي، فلا يظهر ردّه للزوار.',
    publicReplyHiddenNone: 'التقييم مخفي عن الزوار، فلا يُضاف له رد علني.',
    publicReplyPlaceholder: 'اكتب رداً مهذباً يراه كل الزوار',
    publicReplyAdd: 'أضف رداً علنياً',
    publicReplySave: 'نشر الرد',
    publicReplyUpdate: 'حفظ التعديلات',
    publicReplyEdit: 'تعديل الرد',
    publicReplyRemove: 'حذف الرد',
    publicReplyRemoveTitle: 'حذف الرد العلني',
    publicReplyRemoveMessage: 'سيختفي الرد من صفحة المتجر. يبقى أثر الحذف في سجل الإدارة.',
    publicReplyTooShort: 'اكتب الرد قبل نشره',
    publicReplyTooLong: (max) => `الحد الأقصى ${max} حرف`,
    publicReplyBy: (by, when) => `${by} · ${when}`,
    counter: (n, max) => `${n} / ${max}`,
    cancel: 'إلغاء',
    log: 'سجل الإدارة',
    logLoading: 'جارٍ تحميل السجل…',
    logEmpty: 'لا توجد أحداث بعد. يُسجَّل هنا كل نشر وإخفاء ورد علني وتعديل من العميل.',
    logError: 'تعذّر تحميل سجل الإدارة',
    event: {
      hidden: (reason) => `أُخفي: ${reason}`,
      published: 'نُشر',
      returned_to_review: 'أُعيد إلى الانتظار',
      auto_published: 'نُشر تلقائياً بعد انقضاء المهلة',
      reply_added: 'أُضيف رد علني',
      reply_updated: 'عُدّل الرد العلني',
      reply_removed: 'حُذف الرد العلني',
      customer_edit: 'عدّل العميل التقييم فعاد إلى الانتظار',
      submitted: 'أرسل العميل التقييم',
    },
    system: 'النظام',
    customerActor: 'العميل',
    saveFailed: 'تعذّر الحفظ. لم يتغير شيء، حاول مرة أخرى.',
    published: 'نُشر التقييم',
    hidden: 'أُخفي التقييم',
    replySaved: 'نُشر الرد العلني',
    replyRemoved: 'حُذف الرد العلني',
    readMore: 'اقرأ الكل',
    readLess: 'عرض أقل',
    rating: (n) => `تقييم ${n} من 5`,
    listLoading: 'جارٍ تحميل التقييمات…',
    listEmpty: 'لا توجد تقييمات بعد',
    noMatch: 'لا تقييمات تطابق هذا العرض',
    noneWaiting: 'لا تقييم ينتظر قرارك الآن',
    noneHere: 'لا تقييمات في هذا العرض',
    showAll: 'عرض كل التقييمات',
    noText: 'تقييم بلا نص',
    written: (when) => `كُتب ${when}`,
    listError: 'تعذّر تحميل التقييمات',
    privateContact: 'تواصل خاص',
    messageCustomer: 'مراسلة',
    emailShort: 'بريد',
    policy: (days) => `لا يُخفى تقييم إلا لسبب من القائمة، ولا يُعدَّل نص العميل. وما لا يُتخذ فيه قرار خلال ${countWords('day', days, 'ar', { afterPreposition: true })} يُنشر تلقائياً.`,
    openConversation: 'فتح المحادثة',
    conversation: 'محادثة',
    conversationOpen: (when) => `محادثة مفتوحة · آخر رسالة ${when}`,
    conversationSubject: 'الموضوع',
    conversationSubjectFor: (about) => `بخصوص تقييمك: ${about}`,
    conversationBody: 'الرسالة',
    conversationPlaceholder: 'اكتب رسالتك. تصل العميل في صفحة الرسائل في حسابه، ويرد عليك من هناك.',
    conversationSend: 'بدء المحادثة',
    conversationStarted: 'بدأت المحادثة مع العميل',
    conversationSubjectMissing: 'اكتب الموضوع',
    conversationBodyMissing: 'اكتب الرسالة قبل الإرسال',
    conversationNoAccount: 'هذا التقييم غير مرتبط بحساب عميل، فلا يمكن مراسلته.',
    summaryDistribution: 'توزيع النجوم',
  },
  en: {
    status: { published: 'Published', pending: 'Awaiting decision', rejected: 'Hidden' },
    autoPublished: 'Auto-published',
    autoPublishedHint: (days) => `No decision within ${countWords('day', days, 'en')}, so it was published automatically`,
    overdue: (late) => `Overdue ${late}`,
    dueIn: (left) => `Decide within ${left}`,
    dueHint: 'Decision due',
    autoIn: (left) => `Auto-publishes in ${left}`,
    edited: 'Edited by customer',
    editedHint: 'Back to pending with a new decision window',
    storeExperience: 'Store experience',
    unknownCustomer: 'Unknown customer',
    deletedProduct: 'Deleted product',
    publish: 'Publish',
    hide: 'Hide',
    publishOf: (name) => `Publish the review by ${name}`,
    hideOf: (name) => `Hide the review by ${name}`,
    hideReasonLegend: 'Reason for hiding',
    hiddenBecause: (reason) => `Hidden: ${reason}`,
    publicReply: 'Public reply',
    publicReplyTitle: 'Store reply',
    publicReplyHint: 'Shown to everyone under the review on the store. The email reply stays private to the customer.',
    publicReplyPendingHint: 'The review is not published yet, so visitors see the reply once it is.',
    publicReplyHiddenHint: 'The review is hidden, so visitors do not see its reply.',
    publicReplyHiddenNone: 'The review is hidden from visitors, so it takes no public reply.',
    publicReplyPlaceholder: 'Write a courteous reply every visitor can read',
    publicReplyAdd: 'Add a public reply',
    publicReplySave: 'Post reply',
    publicReplyUpdate: 'Save changes',
    publicReplyEdit: 'Edit reply',
    publicReplyRemove: 'Remove reply',
    publicReplyRemoveTitle: 'Remove public reply',
    publicReplyRemoveMessage: 'The reply disappears from the store. The removal stays in the moderation log.',
    publicReplyTooShort: 'Write the reply before posting it',
    publicReplyTooLong: (max) => `${max} characters at most`,
    publicReplyBy: (by, when) => `${by} · ${when}`,
    counter: (n, max) => `${n} / ${max}`,
    cancel: 'Cancel',
    log: 'Moderation log',
    logLoading: 'Loading the log…',
    logEmpty: 'Nothing recorded yet. Every publish, hide, public reply and customer edit appears here.',
    logError: 'Could not load the moderation log',
    event: {
      hidden: (reason) => `Hidden: ${reason}`,
      published: 'Published',
      returned_to_review: 'Returned to pending',
      auto_published: 'Published automatically after the window',
      reply_added: 'Public reply added',
      reply_updated: 'Public reply edited',
      reply_removed: 'Public reply removed',
      customer_edit: 'Customer edited the review, back to pending',
      submitted: 'Customer submitted the review',
    },
    system: 'System',
    customerActor: 'Customer',
    saveFailed: 'Could not save. Nothing changed, try again.',
    published: 'Review published',
    hidden: 'Review hidden',
    replySaved: 'Public reply posted',
    replyRemoved: 'Public reply removed',
    readMore: 'Read all',
    readLess: 'Show less',
    rating: (n) => `Rated ${n} of 5`,
    listLoading: 'Loading reviews…',
    listEmpty: 'No reviews yet',
    noMatch: 'No reviews match this view',
    noneWaiting: 'No review waits for your decision',
    noneHere: 'No reviews in this view',
    showAll: 'Show all reviews',
    noText: 'Rating without text',
    written: (when) => `Written ${when}`,
    listError: 'Could not load reviews',
    privateContact: 'Private contact',
    messageCustomer: 'Message',
    emailShort: 'Email',
    policy: (days) => `A review is hidden only for a listed reason, and the customer’s text is never edited. One without a decision within ${countWords('day', days, 'en')} is published automatically.`,
    openConversation: 'Open chat',
    conversation: 'Conversation',
    conversationOpen: (when) => `Open conversation · last message ${when}`,
    conversationSubject: 'Subject',
    conversationSubjectFor: (about) => `About your review: ${about}`,
    conversationBody: 'Message',
    conversationPlaceholder: 'Write your message. The customer gets it in Messages in their account and replies there.',
    conversationSend: 'Start conversation',
    conversationStarted: 'Conversation started with the customer',
    conversationSubjectMissing: 'Write the subject',
    conversationBodyMissing: 'Write the message first',
    conversationNoAccount: 'This review has no customer account, so the customer cannot be messaged.',
    summaryDistribution: 'Star distribution',
  },
};

export const moderationCopy = (english) => COPY[english ? 'en' : 'ar'];

export const reviewKey = (review) => `${review.source}-${review.id}`;

// Arabic uses Western digits 0-9 like English (ADR 0037); `-u-nu-latn` keeps Intl from
// switching to the locale's default Eastern Arabic digits.
const ARABIC_LOCALE = 'ar-SY-u-nu-latn';

/** Text for a count or rating; both languages show 0-9 (ADR 0037). */
export const localDigits = (value) => String(value);

const relativeFormatters = {};
function relativeFormatter(english) {
  const locale = english ? 'en' : ARABIC_LOCALE;
  if (!relativeFormatters[locale]) relativeFormatters[locale] = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  return relativeFormatters[locale];
}

/** The reviewer's name; a review without a customer account has none. */
export function customerName(review, english) {
  return review.customer || moderationCopy(english).unknownCustomer;
}

/** What a review is about: its product (which may be deleted) or the store experience. */
export function reviewSubject(review, english) {
  const copy = moderationCopy(english);
  if (review.source === 'customer') return copy.storeExperience;
  return review.product || copy.deletedProduct;
}

/** The subject a private email about the review starts with. */
export function emailSubject(review, english) {
  if (english) return `${STORE_NAME}'s reply to your review: ${reviewSubject(review, true)}`;
  return `رد من ${STORE_NAME} على تقييمك${review.source === 'customer' ? ' لتجربة المتجر' : `: ${reviewSubject(review, false)}`}`;
}

export function formatDateTime(iso, english) {
  return iso ? dateTimeText(iso, english) : '';
}

/** «قبل 3 ساعات» / «3 hours ago». */
export function timeAgo(iso, english, now = Date.now()) {
  if (!iso) return '';
  const hours = (new Date(iso).getTime() - now) / HOUR;
  if (Math.abs(hours) < 1) return relativeFormatter(english).format(Math.round(hours * 60), 'minute');
  if (Math.abs(hours) < 48) return relativeFormatter(english).format(Math.round(hours), 'hour');
  return relativeFormatter(english).format(Math.round(hours / 24), 'day');
}

/** A duration such as «12 ساعة» / «12 h» or «4 أيام» / «4 days». */
export function spanText(ms, english) {
  const hours = Math.max(1, Math.round(Math.abs(ms) / HOUR));
  if (hours < 48) {
    if (english) return `${hours} h`;
    if (hours === 1) return 'ساعة';
    if (hours === 2) return 'ساعتين';
    return `${localDigits(hours, false)} ${hours <= 10 ? 'ساعات' : 'ساعة'}`;
  }
  const days = Math.round(hours / 24);
  if (english) return `${days} days`;
  if (days === 2) return 'يومين';
  return `${localDigits(days, false)} ${days <= 10 ? 'أيام' : 'يوماً'}`;
}

/**
 * Where a review stands against the 72-hour window and the 7-day auto-publish.
 * `autoIn` is null for a review that never publishes itself: the server sends no
 * `auto_publish_at` for one that no received order stands behind (ADR 0031).
 * `tone` maps to the kit's Badge variants.
 */
export function deadlineState(review, now = Date.now()) {
  if (review.auto_published) return { kind: 'auto', tone: 'info' };
  if (review.status !== 'pending') return { kind: 'decided', tone: 'default' };
  const due = new Date(review.decision_due_at).getTime();
  const autoIn = review.auto_publish_at ? new Date(review.auto_publish_at).getTime() - now : null;
  if (review.overdue || now > due) {
    return { kind: 'overdue', tone: 'danger', late: now - due, autoIn };
  }
  const left = due - now;
  return { kind: 'open', tone: left < 24 * HOUR ? 'warning' : 'default', left, autoIn };
}

export function deadlineLabel(state, english) {
  const copy = moderationCopy(english);
  if (state.kind === 'auto') return copy.autoPublished;
  if (state.kind === 'overdue') return copy.overdue(spanText(state.late, english));
  if (state.kind === 'open') return copy.dueIn(spanText(state.left, english));
  return '';
}

/** Lanes used to order and group the queue: overdue first, then the soonest deadline. */
export function moderationLane(review, now = Date.now()) {
  const state = deadlineState(review, now);
  if (state.kind === 'overdue') return 'overdue';
  if (state.kind === 'open') return 'open';
  if (state.kind === 'auto') return 'auto';
  return 'decided';
}

/** The board's toolbar filters; they also replace the page's status filter. */
export const STATUS_QUEUE_FILTERS = ['decide', 'overdue', 'published', 'hidden', 'all'];
export const queueFilterLabel = (key, english) => ({
  decide: ['تحتاج قراراً', 'Need a decision'],
  overdue: ['متأخرة', 'Overdue'],
  published: ['منشورة', 'Published'],
  hidden: ['مخفية', 'Hidden'],
  all: ['الكل', 'All'],
})[key][english ? 1 : 0];

export function matchesQueueFilter(review, filter, now = Date.now()) {
  if (filter === 'published') return review.status === 'published';
  if (filter === 'hidden') return review.status === 'rejected';
  const lane = moderationLane(review, now);
  if (filter === 'overdue') return lane === 'overdue';
  if (filter === 'decide') return lane === 'overdue' || lane === 'open';
  return true;
}

/** The search looks at the customer, the product and what was written. */
export function matchesReviewSearch(review, search) {
  const words = search.trim().toLowerCase();
  return !words || [review.customer, review.product, review.text].some((value) => (value ?? '').toLowerCase().includes(words));
}

export function queueCounts(reviews, now = Date.now()) {
  const counts = { decide: 0, overdue: 0, published: 0, hidden: 0, all: reviews.length };
  for (const review of reviews) {
    for (const key of ['decide', 'overdue', 'published', 'hidden']) {
      if (matchesQueueFilter(review, key, now)) counts[key] += 1;
    }
  }
  return counts;
}

/** Average, awaiting-decision count and star distribution for the summary strip. */
export function reviewSummary(reviews) {
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  let pending = 0;
  for (const review of reviews) {
    const rating = Number(review.rating || 0);
    sum += rating;
    if (counts[rating] !== undefined) counts[rating] += 1;
    if (review.status === 'pending') pending += 1;
  }
  const total = reviews.length;
  return {
    total,
    pending,
    average: total > 0 ? sum / total : 0,
    dist: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: counts[stars], pct: total > 0 ? Math.round((counts[stars] / total) * 100) : 0 })),
  };
}

/** A conversation needs the customer's account; a review without one cannot be messaged. */
export const canMessageCustomer = (review) => Boolean(review.customer_user_id);

/** When a decided review got its state; null for one that waits. */
export const decidedAt = (review) => (review.status === 'pending' ? null : review.moderation?.at ?? review.auto_publish_at ?? null);

const LANE_ORDER = { overdue: 0, open: 1, auto: 2, decided: 2 };
/** What waits longest for a decision comes first; behind it the decided ones, the last decision first. */
export function sortByUrgency(reviews, now = Date.now()) {
  return reviews
    .map((review) => {
      const lane = LANE_ORDER[moderationLane(review, now)];
      const at = new Date(lane === 2 ? decidedAt(review) ?? review.submitted_at : review.decision_due_at).getTime() || 0;
      return { review, lane, order: lane === 2 ? -at : at };
    })
    .toSorted((a, b) => (a.lane - b.lane) || (a.order - b.order))
    .map((entry) => entry.review);
}

/**
 * A hidden review takes no public reply: nobody sees it (owner, 2026-12-10).
 * A reply written before the review was hidden stays read-only and can be removed;
 * it shows again if the review is published again.
 */
export const canReplyPublicly = (review) => review.status !== 'rejected';

export function replyVisibilityHint(review, english) {
  const copy = moderationCopy(english);
  if (review.status === 'rejected') return copy.publicReplyHiddenHint;
  if (review.status === 'pending') return copy.publicReplyPendingHint;
  return copy.publicReplyHint;
}

export function validatePublicReply(text, english, max) {
  const copy = moderationCopy(english);
  const trimmed = text.trim();
  if (!trimmed) return copy.publicReplyTooShort;
  if (trimmed.length > max) return copy.publicReplyTooLong(max);
  return '';
}

export function eventLabel(event, english) {
  const copy = moderationCopy(english);
  if (event.action === 'hidden') return copy.event.hidden(reasonLabel(event.reason, english));
  return copy.event[event.action] ?? event.action;
}

export function actorLabel(actor, english) {
  const copy = moderationCopy(english);
  if (!actor || actor === 'system') return copy.system;
  if (actor === 'customer') return copy.customerActor;
  return actor;
}
