// Copy for a failed API request in the page's language (#243).
//
// The backend answers in English. Its `message` never reaches the UI: the
// request tools throw an error whose `message` comes from here, picked by the
// server's code, the 422 field, or the HTTP status, and keep the server's text
// on `serverMessage` for logs. A caller passes the messages it knows better
// than the generic ones; anything it does not name falls back to this copy.

const COPY = {
  ar: {
    0: 'تعذّر الاتصال بالخادم، تحقّق من الاتصال ثم أعد المحاولة.',
    401: 'انتهت الجلسة، سجّل الدخول من جديد.',
    403: 'لا تملك صلاحية لهذا الإجراء.',
    404: 'العنصر المطلوب غير موجود، ربما حُذف للتو.',
    409: 'تغيّرت البيانات منذ فتح الصفحة، حدّثها ثم أعد المحاولة.',
    413: 'الملف أكبر من الحجم المسموح.',
    419: 'انتهت صلاحية الصفحة، حدّثها ثم أعد المحاولة.',
    422: 'بعض الحقول غير صالحة، راجعها ثم أعد المحاولة.',
    international_order: 'للطلبات المشحونة خارج سوريا، تواصل مع الفريق للاتفاق على الرفض أو الإرجاع.',
    own_account: 'لا يمكنك تعطيل حسابك أو تغيير دوره أو كلمة مروره من هنا. غيّر كلمة مرورك من صفحة الملف الشخصي.',
    429: 'محاولات كثيرة متتالية، انتظر قليلاً ثم أعد المحاولة.',
    server: 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.',
    fallback: 'حدث خطأ غير متوقع، أعد المحاولة.',
  },
  en: {
    0: 'Could not reach the server. Check the connection and try again.',
    401: 'Your session has ended. Sign in again.',
    403: 'You do not have permission for this action.',
    404: 'The requested item was not found. It may have just been deleted.',
    409: 'The data changed since the page opened. Refresh it and try again.',
    413: 'The file is larger than the allowed size.',
    419: 'This page has expired. Refresh it and try again.',
    422: 'Some fields are not valid. Review them and try again.',
    international_order: 'For orders shipped outside Syria, contact the team to arrange a refusal or return.',
    own_account: 'You cannot disable your own account, or change its role or password here. Change your password on the Profile page.',
    429: 'Too many attempts. Wait a moment and try again.',
    server: 'Something went wrong on the server. Try again shortly.',
    fallback: 'Something went wrong. Try again.',
  },
};

export function pageLanguage() {
  const lang = globalThis.document?.documentElement?.lang;
  return typeof lang === 'string' && lang.toLowerCase().startsWith('en') ? 'en' : 'ar';
}

// A `*` segment stands for one numeric index: `images.*` matches `images.2`,
// `items.*.unit_ordinal` matches `items.0.unit_ordinal`.
function fieldMatches(pattern, field) {
  if (pattern === field) return true;
  const want = pattern.split('.');
  const have = field.split('.');
  return want.length === have.length
    && want.every((segment, index) => (segment === '*' ? /^\d+$/.test(have[index]) : segment === have[index]));
}

/**
 * Text for a failed request.
 *
 * @param {{ status?: number, body?: any }} failure  the HTTP status (0 when the server was not reached) and parsed body
 * @param {{
 *   lang?: 'ar' | 'en',
 *   byCode?: Record<string, string>,    // the server's `code` or `error_code`
 *   byField?: Record<string, string>,   // a 422 `errors` key; a `*` segment is one index (`images.*`, `items.*.qty`)
 *   byStatus?: Record<number | '5xx', string>,  // '5xx' names every server error an exact status does not
 *   fallback?: string,                  // statuses with no generic copy (400, other 4xx)
 * }} [options]
 */
export function apiErrorMessage({ status, body } = {}, options = {}) {
  const { byCode = {}, byField = {}, byStatus = {}, fallback } = options;
  const copy = COPY[options.lang ?? pageLanguage()] ?? COPY.ar;
  const payload = body && typeof body === 'object' ? body : {};

  const code = typeof payload.code === 'string' ? payload.code : payload.error_code;
  if (typeof code === 'string' && byCode[code]) return byCode[code];
  if (code === 'own_account') return copy.own_account;

  if (status === 422 && payload.errors && typeof payload.errors === 'object') {
    for (const field of Object.keys(payload.errors)) {
      const pattern = Object.keys(byField).find((key) => fieldMatches(key, field));
      if (pattern) return byField[pattern];
      if (field === 'international_order') return copy.international_order;
    }
  }

  const serverError = typeof status === 'number' && status >= 500;
  if (byStatus[status]) return byStatus[status];
  if (serverError && byStatus['5xx']) return byStatus['5xx'];
  if (copy[status]) return copy[status];
  if (serverError) return copy.server;
  return fallback || copy.fallback;
}

/** The server's own text, for logs only. */
export function serverMessageOf(error) {
  if (!error || typeof error !== 'object') return '';
  if (typeof error.serverMessage === 'string') return error.serverMessage;
  const body = error.body ?? error.payload;
  return body && typeof body === 'object' && typeof body.message === 'string' ? body.message : '';
}

/**
 * An Error for a failed request: `message` from `apiErrorMessage`, plus `status`, the parsed
 * `body` (also as `payload`) and the server's `serverMessage`. Pass `ErrorClass` to keep a
 * module's own error type (its constructor takes `(message, status, body)`).
 */
export function createApiError(status, body, options = {}, ErrorClass = null) {
  const message = apiErrorMessage({ status, body }, options);
  const error = ErrorClass ? new ErrorClass(message, status, body) : new Error(message);
  error.status = status;
  error.body = body;
  error.payload = body;
  error.serverMessage = body && typeof body === 'object' && typeof body.message === 'string' ? body.message : '';
  return error;
}
