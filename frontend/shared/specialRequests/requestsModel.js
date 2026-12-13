// The admin's board of custom («طلب مخصص») and wholesale («طلب جملة») requests (spec #245).
// The stage list mirrors backend/app/Support/SpecialOrderStatus.php; `fromApi` maps the admin
// API's request (SpecialOrderPresenter::forAdmin) to the shape the board's components read.
//
// Prototype round 4 (owner, 12 Dec 2026): the board answers «الدور عند مين؟» (whose turn is it?).
// Three columns: «بانتظارنا» (new, in progress, replied, awaiting a quote), «بانتظار الزبون»
// (the price was sent) and «قيد التنفيذ» (preparing, shipped). Delivered, rejected, closed and
// cancelled requests leave the board for the log. The 11 stored statuses are unchanged; the
// follow-up stages move by themselves on the server (opening, messages, sending the price).
// The customer sees «بانتظار الموافقة» until the decision.

/** Stages before the decision, in board order. */
export const STATUSES = ['new', 'in_progress', 'replied', 'awaiting_quote', 'awaiting_customer'];
/** The online-order path an accepted request follows. */
export const EXECUTION_STATUSES = ['processing', 'shipped', 'completed'];
/** The board's columns, by whose turn it is. */
export const LANES = ['ours', 'customer', 'execution'];

export const LANE_META = {
  ours: {
    ar: 'بانتظارنا',
    en: 'Our turn',
    hint: { ar: 'جديد، أو نتواصل مع الزبون ونسعّر.', en: 'New, or we are talking with the customer and pricing.' },
  },
  customer: {
    ar: 'بانتظار الزبون',
    en: 'Customer’s turn',
    hint: { ar: 'أرسلنا السعر، وننتظر موافقته.', en: 'We sent the price and are waiting for their approval.' },
  },
  execution: {
    ar: 'قيد التنفيذ',
    en: 'Being made',
    hint: { ar: 'وافق الزبون: تجهيز، ثم شحن، ثم تسليم.', en: 'The customer approved: prepare, ship, then deliver.' },
  },
};

/** The route a request follows, as the request page's stepper shows it; `lane` is whose turn each step is. */
export const ROUTE = [
  { lane: 'ours', ar: 'جديد', en: 'New' },
  { lane: 'ours', ar: 'نتواصل ونسعّر', en: 'Talk and price' },
  { lane: 'customer', ar: 'موافقة الزبون', en: 'Customer approves' },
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
  awaiting_customer: { ar: 'بانتظار موافقة الزبون', en: 'Awaiting the customer’s approval' },
  processing: { ar: 'قيد التجهيز', en: 'Preparing' },
  shipped: { ar: 'تم الشحن', en: 'Shipped' },
  completed: { ar: 'تم التسليم', en: 'Delivered' },
  rejected: { ar: 'مرفوض', en: 'Rejected' },
  closed: { ar: 'مغلق', en: 'Closed' },
  // «ملغي», as online orders say it (spec #245, assumption 1).
  cancelled: { ar: 'ملغي', en: 'Cancelled' },
};

/** Keyed by the API's `type`. */
export const TYPE_META = {
  custom: { ar: 'طلب مخصص', en: 'Custom order', short: { ar: 'مخصص', en: 'Custom' } },
  wholesale: { ar: 'طلب جملة', en: 'Wholesale request', short: { ar: 'جملة', en: 'Wholesale' } },
};

export const OTHER_PRODUCT = { ar: 'أخرى', en: 'Other' };

export const statusLabel = (status, english) => STATUS_META[status]?.[english ? 'en' : 'ar'] ?? status;
export const typeLabel = (type, english) => TYPE_META[type]?.[english ? 'en' : 'ar'] ?? type;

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

/** The next step on the online-order path, or null once delivered. */
export function nextExecutionStatus(status) {
  const index = EXECUTION_STATUSES.indexOf(status);
  return index >= 0 && index < EXECUTION_STATUSES.length - 1 ? EXECUTION_STATUSES[index + 1] : null;
}

/** The amount received at «تم التسليم» (#263), or null before delivery. */
export const collectedAmount = (request) => request.collection?.amount ?? null;

/**
 * The message «أرسل السعر للزبون» fills in, in Arabic (the storefront's first language). The server
 * writes the same sentence when the message is left empty (SpecialRequestQuoteService::defaultMessage).
 */
export function quoteMessage(request, price) {
  const reference = request.type === 'wholesale' ? 'طلب الجملة' : 'طلبك المخصص';
  const amount = price === null || price === undefined ? '…' : formatMoney(price, false);
  return `السعر المقترح لـ${reference} #${request.id}: ${amount}. إن كان مناسباً، ردّ علينا بموافقتك لنبدأ التجهيز.`;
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

/** «طلب مخصص #12»: both types share one table, so the id alone is unique. */
export const requestReference = (request, english) => `${typeLabel(request.type, english)} #${request.id}`;

/** A line's product name: the catalog name, the name kept when it was sent, or «أخرى». */
export function productName(item, english) {
  const name = item?.product?.name ?? item?.product_name;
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

/** Text the list search looks in. */
export function searchText(request) {
  return [
    request.customer?.name,
    request.customer?.email,
    request.organization?.name,
    request.notes,
    ...(request.items ?? []).flatMap((item) => [item.description, item.product?.name, item.product_name]),
    `#${request.id}`,
  ].filter(Boolean).join(' ').toLowerCase();
}

/**
 * @param filters `{ type: 'all'|'custom'|'wholesale', search }`
 */
export function filterRequests(requests, filters) {
  const query = filters.search?.trim().toLowerCase() ?? '';
  return requests.filter((request) => {
    if (filters.type && filters.type !== 'all' && request.type !== filters.type) return false;
    if (query && !searchText(request).includes(query)) return false;
    return true;
  });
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

/** A lane's cards: in «بانتظارنا» the new ones first; otherwise the list's order (newest first). */
export function laneRequests(requests, lane) {
  const inLane = requests.filter((request) => laneOf(request) === lane);
  if (lane !== 'ours') return inLane;
  return [...inLane.filter((r) => r.status === 'new'), ...inLane.filter((r) => r.status !== 'new')];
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
  const date = new Date(iso.length === 10 ? `${iso}T12:00:00+03:00` : iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(english ? 'en-GB' : 'ar-SY-u-nu-latn', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Damascus',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
    ...(date.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  }).format(date);
}

/** «قبل ساعتين», "2 h ago". */
export function formatAge(iso, english, now = Date.now()) {
  if (!iso) return '';
  const minutes = Math.max(1, Math.round((now - new Date(iso)) / 60000));
  const rtf = new Intl.RelativeTimeFormat(english ? 'en' : 'ar-u-nu-latn', { numeric: 'auto', style: 'short' });
  if (minutes < 60) return rtf.format(-minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (hours < 24) return rtf.format(-hours, 'hour');
  const days = Math.round(hours / 24);
  if (days < 14) return rtf.format(-days, 'day');
  return formatDate(iso, english);
}

export function formatMoney(amount, english) {
  if (amount === null || amount === undefined || amount === '') return null;
  // Matches the staff apps' formatCurrency: "6,000 $" in Arabic, "$6,000" in English.
  const number = Number(amount).toLocaleString('en-US', { maximumFractionDigits: 2 });
  return english ? `$${number}` : `${number} $`;
}

export const formatNumber = (value, english) => new Intl.NumberFormat(english ? 'en-US' : 'ar-SY-u-nu-latn').format(value);
