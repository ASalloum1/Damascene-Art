import { formatCurrency } from '../staffCurrency.mjs';
import { fullDateText, timeText } from '../staffDateTime.mjs';
import { holdsPhone, holdsWords } from '../searchText.mjs';
import { toLatinDecimal } from '../toLatinDigits.mjs';
// The admin's board of custom («طلب مخصص»), wholesale («طلب جملة») and restoration («طلب ترميم»)
// requests (specs #245, #412).
// The stage list mirrors backend/app/Support/SpecialOrderStatus.php; `fromApi` maps the admin
// API's request (SpecialOrderPresenter::forAdmin) to the shape the board's components read.
//
// Prototype round 4 (owner, 12 Dec 2026): the board answers «الدور عند مين؟» (whose turn is it?).
// Three columns: «بانتظارنا» (new, in progress, replied, awaiting a quote), «بانتظار العميل»
// (the price was sent) and «قيد التنفيذ» (preparing, shipped). Delivered, rejected, closed and
// cancelled requests leave the board for the log. The 11 stored statuses are unchanged; the
// follow-up stages move by themselves on the server (opening, messages, sending the price).
// The customer sees «بانتظار الموافقة» until the decision.

/** Stages before the decision, in board order. */
export const STATUSES = ['new', 'in_progress', 'replied', 'awaiting_quote', 'awaiting_customer'];
/** The board's columns, by whose turn it is. */
export const LANES = ['ours', 'customer', 'execution'];

export const LANE_META = {
  ours: { ar: 'بانتظارنا', en: 'Our turn' },
  customer: { ar: 'بانتظار العميل', en: 'Customer’s turn' },
  execution: { ar: 'قيد التنفيذ', en: 'Being made' },
};

/** What the three columns hold, for the «i» of the page: a sentence each. */
export const BOARD_HELP = {
  ar: [
    '«بانتظارنا»: طلب جديد، أو نتواصل مع العميل ونسعّر. الجديد أولاً، ثم من ينتظر أطول.',
    '«بانتظار العميل»: أرسلنا السعر وننتظر موافقته.',
    '«قيد التنفيذ»: وافق العميل، فنجهّز الطلب ونشحنه ثم نسلّمه.',
    'ما سُلّم أو رُفض أو أُغلق أو أُلغي يخرج من اللوحة ويظهر في السجلّ، ويجده البحث أيضاً.',
  ],
  en: [
    '“Our turn”: a new request, or we are talking with the customer and pricing. New ones first, then who waits longest.',
    '“Customer’s turn”: we sent the price and wait for approval.',
    '“Being made”: the customer approved; we prepare, ship, then deliver.',
    'A request that was delivered, rejected, closed or cancelled leaves the board and shows in the log. The search finds it too.',
  ],
};

/** The route a request follows, as the request page's stepper shows it; `lane` is whose turn each step is. */
export const ROUTE = [
  { lane: 'ours', ar: 'جديد', en: 'New' },
  { lane: 'ours', ar: 'نتواصل ونسعّر', en: 'Talk and price' },
  { lane: 'customer', ar: 'موافقة العميل', en: 'Customer approves' },
  { lane: 'execution', ar: 'تجهيز', en: 'Prepare' },
  { lane: 'execution', ar: 'شحن', en: 'Ship' },
  { lane: 'execution', ar: 'تسليم', en: 'Deliver' },
];

/**
 * The step a request is at on ROUTE (an index), or -1 once it ended without delivery. Once
 * shipped, «شحن» is done and «تسليم» is next; once delivered, every step is done.
 */
export function routeStep(request) {
  switch (request.status) {
    case 'new': return 0;
    case 'in_progress':
    case 'replied':
    case 'awaiting_quote': return 1;
    case 'awaiting_customer': return 2;
    case 'processing': return 3;
    case 'shipped':
    case 'completed': return 5;
    default: return -1;
  }
}

/**
 * What a request's main button does at its status, or null when it has none. The page's band
 * and the board's card show the same button.
 */
export function mainAction(status) {
  switch (status) {
    case 'new':
    case 'in_progress':
    case 'replied':
    case 'awaiting_quote': return 'quote';
    case 'awaiting_customer': return 'accept';
    case 'processing': return 'ship';
    case 'shipped': return 'deliver';
    default: return null;
  }
}

export const STATUS_META = {
  new: { ar: 'جديد', en: 'New' },
  in_progress: { ar: 'قيد المعالجة', en: 'In progress' },
  replied: { ar: 'تم الرد', en: 'Replied' },
  awaiting_quote: { ar: 'بانتظار التسعير', en: 'Awaiting a quote' },
  // One name wherever a status shows (round-4 test, 13 Dec 2026).
  awaiting_customer: { ar: 'بانتظار موافقة العميل', en: 'Awaiting the customer’s approval' },
  processing: { ar: 'قيد التجهيز', en: 'Preparing' },
  shipped: { ar: 'تم الشحن', en: 'Shipped' },
  completed: { ar: 'تم التسليم', en: 'Delivered' },
  rejected: { ar: 'مرفوض', en: 'Rejected' },
  closed: { ar: 'مغلق', en: 'Closed' },
  // «ملغي», as online orders say it (spec #245, assumption 1).
  cancelled: { ar: 'ملغي', en: 'Cancelled' },
};

/** The colour of a status, as on every staff page (ui/Badge.jsx). */
export const STATUS_LOOK = {
  new: 'warning', in_progress: 'warning', awaiting_quote: 'warning', replied: 'info', awaiting_customer: 'info',
  processing: 'info', shipped: 'info', completed: 'success', rejected: 'danger', cancelled: 'danger', closed: 'default',
};

/** Keyed by a request's kind (`requestKind`). */
export const TYPE_META = {
  custom: { ar: 'طلب مخصص', en: 'Custom order', short: { ar: 'مخصص', en: 'Custom' } },
  wholesale: { ar: 'طلب جملة', en: 'Wholesale request', short: { ar: 'جملة', en: 'Wholesale' } },
  restoration: { ar: 'طلب ترميم', en: 'Restoration request', short: { ar: 'ترميم', en: 'Restoration request' } },
};

export const OTHER_PRODUCT = { ar: 'أخرى', en: 'Other' };

export const statusLabel = (status, english) => STATUS_META[status]?.[english ? 'en' : 'ar'] ?? status;
export const typeLabel = (type, english) => TYPE_META[type]?.[english ? 'en' : 'ar'] ?? type;

/**
 * What a request is called: `custom`, `wholesale` or `restoration`, as `SpecialOrder::kind()`
 * says on the server. A restoration is a custom order in the API (`type`), counted and filtered
 * as one, that carries `restoration` (ADR 0061).
 */
export const requestKind = (request) => (request.restoration ? 'restoration' : request.type);

/** Whom a request is from: the organization, or the customer. */
export const whoSent = (request) => request.organization?.name ?? request.customer.name;

export const isOpen = (request) => STATUSES.includes(request.status);
export const isExecuting = (request) => request.status === 'processing' || request.status === 'shipped';
export const onBoard = (request) => isOpen(request) || isExecuting(request);

/** Whose turn it is: the board column a request sits in, or null once it left the board. */
export function laneOf(request) {
  if (isExecuting(request)) return 'execution';
  if (request.status === 'awaiting_customer') return 'customer';
  return isOpen(request) ? 'ours' : null;
}

export const laneLabel = (lane, english) => LANE_META[lane]?.[english ? 'en' : 'ar'] ?? lane;

/** What the customer sees in «طلباتي». */
export function customerStatusLabel(request, english) {
  if (isOpen(request)) return english ? 'Awaiting approval' : 'بانتظار الموافقة';
  return statusLabel(request.status, english);
}

/** The amount received at «تم التسليم» (#263), or null before delivery. */
export const collectedAmount = (request) => request.collection?.amount ?? null;

const QUOTE_REFERENCE = { custom: 'طلبك المخصص', wholesale: 'طلب الجملة', restoration: 'طلب الترميم' };

// The Arabic quote the staff editor proposes before sending a message.
export function quoteMessage(request, price) {
  const reference = QUOTE_REFERENCE[requestKind(request)];
  const amount = price === null || price === undefined ? '…' : formatMoney(price, false);
  return `السعر المقترح ل${reference} #${request.id}: ${amount}. إن كان مناسباً، ردّ علينا بموافقتك لنبدأ التجهيز.`;
}

/** The staff member's own message after the price changed: the old price in it becomes the new one. */
export function repriceMessage(message, from, to) {
  if (from === null) return message.replace(': …', () => `: ${formatMoney(to)}`);
  const old = formatMoney(from).replace(/[$.]/g, '\\$&');
  return message.replace(new RegExp(`${old}(?!\\d|[.,]\\d)`, 'g'), () => formatMoney(to));
}

/** Whether a message names this amount, however it is written: «$1,450», «1450.00» or in Arabic digits. The request's own number is no price. */
export function namesAmount(message, amount) {
  const numbers = toLatinDecimal(message).replace(/#\s*\d+/g, ' ').replace(/(\d)[,٬](?=\d{3}(?!\d))/g, '$1').match(/\d+(?:\.\d+)?/g) ?? [];
  return numbers.some((number) => Number(number) === amount);
}

// A move the request's current stage no longer allows (409 from the server, #260), keyed by its
// `code`. The board shows this text, never the server's message, and reloads the request.
const REFUSED_MOVES = {
  request_decided: {
    ar: 'اتُّخذ قرار في هذا الطلب من مكان آخر. تعرض الصفحة الآن حالته الحالية.',
    en: 'This request was already decided elsewhere. The page now shows its current state.',
  },
  request_not_in_execution: {
    ar: 'لم يعد هذا الطلب قيد التنفيذ. تعرض الصفحة الآن حالته الحالية.',
    en: 'This request is no longer being executed. The page now shows its current state.',
  },
  stage_skipped: {
    ar: 'تغيّرت مرحلة هذا الطلب في مكان آخر، ولا يمكن تخطّي مرحلة. تعرض الصفحة الآن مرحلته الحالية.',
    en: 'This request’s stage changed elsewhere, and a stage cannot be skipped. The page now shows its current stage.',
  },
};

const SAVE_ERRORS = {
  price: {
    ar: 'لم يُقبل السعر: أدخل رقماً أكبر من صفر، بخانتين عشريتين على الأكثر.',
    en: 'The price was not accepted: enter a number above zero, with at most two decimals.',
  },
  amount: {
    ar: 'لم يُقبل المبلغ: أدخل رقماً أكبر من صفر، بخانتين عشريتين على الأكثر.',
    en: 'The amount was not accepted: enter a number above zero, with at most two decimals.',
  },
  invalid: { ar: 'لم يُقبل ما أدخلته. راجعه ثم أعد المحاولة.', en: 'What you entered was not accepted. Check it and try again.' },
  forbidden: { ar: 'لا تملك صلاحية تغيير هذا الطلب.', en: 'You do not have permission to change this request.' },
  missing: { ar: 'لم يعد هذا الطلب موجوداً.', en: 'This request no longer exists.' },
  connection: { ar: 'لم يُحفظ التغيير. تحقق من الاتصال ثم أعد المحاولة.', en: 'The change was not saved. Check the connection and try again.' },
};

/** A refused move: the request changed elsewhere, so the page reloads it. */
export const isRefusedMove = (error) => error?.status === 409 && Boolean(REFUSED_MOVES[error?.body?.code]);

/** The board's own text for a failed save, by the server's status and `code`. */
export function saveErrorText(error, english) {
  const lang = english ? 'en' : 'ar';
  if (isRefusedMove(error)) return REFUSED_MOVES[error.body.code][lang];
  if (error?.status === 422) {
    const errors = error.body?.errors ?? {};
    if (errors.price) return SAVE_ERRORS.price[lang];
    if (errors.amount) return SAVE_ERRORS.amount[lang];
    return SAVE_ERRORS.invalid[lang];
  }
  if (error?.status === 403) return SAVE_ERRORS.forbidden[lang];
  if (error?.status === 404) return SAVE_ERRORS.missing[lang];
  return SAVE_ERRORS.connection[lang];
}

/** «طلب مخصص #12»: every kind shares one table, so the id alone is unique. */
export const requestReference = (request, english) => `${typeLabel(requestKind(request), english)} #${request.id}`;

/**
 * A line's product name in the interface language: the catalog name (in English the
 * staff's English name or its translation, #264), the name kept when it was sent, or «أخرى».
 */
export function productName(item, english) {
  const name = (english ? item?.product?.english_name : null) || item?.product?.name || item?.product_name;
  if (name) return name;
  return english ? OTHER_PRODUCT.en : OTHER_PRODUCT.ar;
}

/** Sum of the line quantities. */
export const totalQuantity = (items) => items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

/**
 * The admin API's request (`GET /api/admin/special-requests`) in the board's shape.
 * `support_conversation` is the request's site conversation, `{ id, status, unread,
 * last_message_at }` or null (#262); `quote` the last price sent, `collection` the amount
 * received at delivery (#263).
 */
export function fromApi(request) {
  // A wholesale budget carries its basis (for the whole order or per product, #259).
  const budget = request.type === 'wholesale' && request.budget !== null && request.budget !== undefined
    ? { amount: request.budget, basis: request.budget_basis ?? 'total' }
    : request.budget;
  return {
    ...request,
    budget,
    key: String(request.id),
    items: request.items ?? [],
    photo: request.photo_url ?? null,
    date: request.created_at,
    unread: Boolean(request.unread),
    customer: request.customer ?? { name: '', email: null, phone: null },
    cancellation: request.cancellation ?? null,
    collection: request.collection ?? null,
    quote: request.quote ?? null,
    support_conversation: request.support_conversation ?? null,
  };
}

/** Whether the typed words stand in the request: who sent it, what for, its kind, its number or the phone. */
export function matchesRequest(request, typed) {
  const { ar, en } = TYPE_META[requestKind(request)];
  const words = [
    ar,
    en,
    request.customer?.name,
    request.customer?.email,
    request.organization?.name,
    request.notes,
    request.restoration?.note,
    ...(request.items ?? []).flatMap((item) => [item.description, item.product?.name, item.product?.english_name, item.product_name]),
    `#${request.id}`,
  ];
  return holdsWords(words, typed) || holdsPhone([request.customer?.phone, request.contact?.phone].filter(Boolean), typed);
}

/**
 * @param filters `{ type: 'all'|'custom'|'wholesale', search }`
 */
export function filterRequests(requests, { type = 'all', search = '' }) {
  return requests.filter((request) => (type === 'all' || request.type === type) && matchesRequest(request, search));
}

/** Counts in one pass: per type and per lane, unread, and new-or-unread («تحتاج انتباهاً»). */
export function countRequests(requests) {
  const counts = { all: requests.length, custom: 0, wholesale: 0, unread: 0, attention: 0 };
  for (const lane of LANES) counts[lane] = 0;
  for (const request of requests) {
    counts[request.type] = (counts[request.type] ?? 0) + 1;
    const lane = laneOf(request);
    if (lane) counts[lane] += 1;
    if (request.unread) counts.unread += 1;
    if (request.unread || request.status === 'new') counts.attention += 1;
  }
  return counts;
}

/** Since when a request stands in its column: sent by the customer, priced by us, or accepted. */
export function laneSince(request) {
  const at = { customer: request.quote?.at, execution: request.decision?.at }[laneOf(request)];
  return at ?? request.date;
}

/**
 * A column's cards: who waits longest comes first; in «بانتظارنا» the new ones before the others (owner, round 4).
 * `held` holds the ids of requests that were new when they were opened here: they keep their place until the board is
 * opened again.
 */
export function laneRequests(requests, lane, held = new Set()) {
  const isNew = (request) => lane === 'ours' && (request.status === 'new' || held.has(request.id));
  return requests.filter((request) => laneOf(request) === lane)
    .sort((a, b) => Number(isNew(b)) - Number(isNew(a)) || new Date(laneSince(a)) - new Date(laneSince(b)) || a.id - b.id);
}

/** When a request left the board: delivered, rejected, closed or cancelled. */
export const leftAt = (request) => request.cancellation?.at ?? request.collection?.at ?? request.decision?.at ?? request.date;

/** The requests that left the board and match a search, the latest first. */
export function leftRequests(requests, filters) {
  if (!filters.search?.trim()) return [];
  return filterRequests(requests.filter((request) => !onBoard(request)), filters)
    .sort((a, b) => new Date(leftAt(b)) - new Date(leftAt(a)) || b.id - a.id);
}

/** «تحتاج انتباهاً»: new or unread requests on the board, for the sidebar badge. */
export const attentionCount = (requests) => requests.filter((r) => onBoard(r) && (r.unread || r.status === 'new')).length;

const DAY = 24 * 60 * 60 * 1000;

/** Days from now to a requested delivery date (negative when past). */
export function daysUntil(dateString, now = Date.now()) {
  if (!dateString) return null;
  const target = new Date(`${dateString}T12:00:00+03:00`);
  return Math.round((target - now) / DAY);
}

/** A wholesale request on the board whose delivery date is within three weeks. */
export const deliverySoon = (request) => request.type === 'wholesale'
  && onBoard(request)
  && (daysUntil(request.delivery?.date) ?? Infinity) <= 21;

export function formatDate(iso, english, withTime = false) {
  if (!iso) return '';
  const day = fullDateText(iso);
  return withTime ? `${day} · ${timeText(iso, english)}` : day;
}

export function formatMoney(amount) {
  if (amount === null || amount === undefined || amount === '') return null;
  return formatCurrency(amount);
}

export const formatNumber = (value, english) => new Intl.NumberFormat(english ? 'en-US' : 'ar-SY-u-nu-latn').format(value);
