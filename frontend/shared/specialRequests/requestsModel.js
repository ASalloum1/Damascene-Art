// The admin's board of custom («طلب مخصص») and wholesale («طلب جملة») requests (spec #245),
// ported from the approved prototype (#244, 59788eac). The stage list mirrors
// backend/app/Support/SpecialOrderStatus.php; `fromApi` maps the admin API's request
// (SpecialOrderPresenter::forAdmin) to the shape the board's components read.
//
// Owner decisions (11 Dec 2026, #244 round 2):
// - Stages before the decision: جديد، قيد المعالجة، تم الرد، بانتظار التسعير، بانتظار موافقة الزبون على السعر.
// - The admin then accepts (with the price agreed with the customer) or rejects. An accepted
//   request follows the online-order path: قيد التجهيز، تم الشحن، تم التسليم.
// - A request that is not accepted ends one of two ways (owner, 11 Dec 2026): «مرفوض» when
//   the store declines it, «مغلق» when the inquiry ended or the customer chose not to go on.
//   Both leave the board for the log, so the board keeps its six columns.
// - The customer sees «بانتظار الموافقة» until the decision.

/** Stages before the decision, in board order. */
export const STATUSES = ['new', 'in_progress', 'replied', 'awaiting_quote', 'awaiting_customer'];
/** The online-order path an accepted request follows. */
export const EXECUTION_STATUSES = ['processing', 'shipped', 'completed'];
/** Board columns: the open stages, then accepted requests still being executed. */
export const BOARD_COLUMNS = [...STATUSES, 'execution'];

export const STATUS_META = {
  new: { ar: 'جديد', en: 'New' },
  in_progress: { ar: 'قيد المعالجة', en: 'In progress' },
  replied: { ar: 'تم الرد', en: 'Replied' },
  awaiting_quote: { ar: 'بانتظار التسعير', en: 'Awaiting a quote' },
  awaiting_customer: {
    ar: 'بانتظار موافقة الزبون على السعر',
    en: 'Awaiting the customer’s approval of the price',
    short: { ar: 'بانتظار موافقة الزبون', en: 'Awaiting the customer' },
  },
  processing: { ar: 'قيد التجهيز', en: 'Preparing' },
  shipped: { ar: 'تم الشحن', en: 'Shipped' },
  completed: { ar: 'تم التسليم', en: 'Delivered' },
  rejected: { ar: 'مرفوض', en: 'Rejected' },
  closed: { ar: 'مغلق', en: 'Closed' },
  // «ملغي», as online orders say it (spec #245, assumption 1).
  cancelled: { ar: 'ملغي', en: 'Cancelled' },
  execution: { ar: 'قيد التنفيذ', en: 'Being executed' },
};

/** Keyed by the API's `type`. */
export const TYPE_META = {
  custom: { ar: 'طلب مخصص', en: 'Custom order', short: { ar: 'مخصص', en: 'Custom' } },
  wholesale: { ar: 'طلب جملة', en: 'Wholesale request', short: { ar: 'جملة', en: 'Wholesale' } },
};

export const OTHER_PRODUCT = { ar: 'أخرى', en: 'Other' };

export const statusLabel = (status, english) => STATUS_META[status]?.[english ? 'en' : 'ar'] ?? status;
export const shortStatusLabel = (status, english) => (STATUS_META[status]?.short ?? STATUS_META[status])?.[english ? 'en' : 'ar'] ?? status;
export const typeLabel = (type, english) => TYPE_META[type]?.[english ? 'en' : 'ar'] ?? type;

export const isOpen = (request) => STATUSES.includes(request.status);
export const isExecuting = (request) => request.status === 'processing' || request.status === 'shipped';
export const onBoard = (request) => isOpen(request) || isExecuting(request);
export const columnOf = (request) => (isExecuting(request) ? 'execution' : request.status);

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

// SEAM(#263): collected amounts are recorded at «تم التسليم»; none are stored yet.
export const collectedAmount = (request) => (request.payments ?? []).reduce((sum, payment) => sum + payment.amount, 0);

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
  if (error?.status === 422) return (error.body?.errors?.price ? SAVE_ERRORS.price : SAVE_ERRORS.invalid)[lang];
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
 * `payments` stays empty until #263 adds them. `support_conversation` is the request's
 * site conversation, `{ id, status, unread, last_message_at }` or null (#262).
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
    payments: request.payments ?? [],
    cancellation: request.cancellation ?? null,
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

/** Counts in one pass: per type and per column, unread, and new-or-unread («تحتاج انتباهاً»). */
export function countRequests(requests) {
  const counts = { all: requests.length, custom: 0, wholesale: 0, unread: 0, attention: 0 };
  for (const column of BOARD_COLUMNS) counts[column] = 0;
  for (const request of requests) {
    counts[request.type] = (counts[request.type] ?? 0) + 1;
    counts[columnOf(request)] = (counts[columnOf(request)] ?? 0) + 1;
    if (request.unread) counts.unread += 1;
    if (request.unread || request.status === 'new') counts.attention += 1;
  }
  return counts;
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
