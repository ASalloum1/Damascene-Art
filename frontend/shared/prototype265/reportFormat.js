// PROTOTYPE ONLY (#265). Formatting and arithmetic shared by the report variants.
// Digits are always 0-9, in Arabic and English. Money is summed in integer cents.

// Times show in the viewer's local time, as the current pages do; days group in the
// report's own timezone (`report.period.timezone`) so they match the API's period.
export const REPORT_TIMEZONE = undefined;

/** '12.50' | 12.5 | null → 1250 | null */
export function toCents(value) {
  if (value === null || value === undefined || value === '') return null;
  const match = String(value).trim().match(/^(-?)(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.round(number * 100) : null;
  }
  const cents = Number(match[2]) * 100 + Number((match[3] || '').padEnd(2, '0'));
  return match[1] === '-' ? -cents : cents;
}

const moneyFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** Cents → '1,250 $' (Arabic) or '$1,250' (English); null → the dash the tables use. */
export function formatMoneyCents(cents, english, { signed = false } = {}) {
  if (cents === null || cents === undefined || Number.isNaN(cents)) return '—';
  const sign = cents < 0 ? '−' : (signed && cents > 0 ? '+' : '');
  const body = moneyFormat.format(Math.abs(cents) / 100);
  // Arabic text keeps the amount, its sign and the currency together in one LTR run.
  return english ? `${sign}$${body}` : `\u2066${sign}${body} $\u2069`;
}

export function formatMoney(value, english, options) {
  return formatMoneyCents(toCents(value), english, options);
}

function dateFormatter(english, options, timeZone = REPORT_TIMEZONE) {
  return new Intl.DateTimeFormat(english ? 'en-GB' : 'ar-SY-u-nu-latn', { timeZone, numberingSystem: 'latn', ...options });
}

export function formatDay(value, english, timeZone) {
  if (!value) return '—';
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return dateFormatter(english, { weekday: 'short', day: 'numeric', month: 'short' }, timeZone).format(date);
}

export function formatShortDay(value, english, timeZone) {
  if (!value) return '—';
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value);
  return dateFormatter(english, { day: 'numeric', month: 'short' }, timeZone).format(date);
}

export function formatTime(value, english, timeZone) {
  if (!value) return '—';
  return dateFormatter(english, { hour: '2-digit', minute: '2-digit', hour12: false }, timeZone).format(new Date(value));
}

export function formatDateTime(value, english, timeZone) {
  if (!value) return '—';
  return `${formatShortDay(value, english, timeZone)} · ${formatTime(value, english, timeZone)}`;
}

/** The report day (YYYY-MM-DD) of an ISO timestamp, in the report's timezone. */
export function dayKey(value, timeZone = REPORT_TIMEZONE) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** The viewer's local day, as the current pages default to. */
export function todayKey() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function shiftDay(key, days) {
  const date = new Date(`${key}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Every day key from `from` to `to`, inclusive (capped at 92 days). */
export function daysBetween(from, to) {
  const days = [];
  for (let key = from; key <= to && days.length < 92; key = shiftDay(key, 1)) days.push(key);
  return days;
}

export const PERIOD_PRESETS = [
  { id: 'today', ar: 'اليوم', en: 'Today' },
  { id: 'week', ar: 'آخر 7 أيام', en: 'Last 7 days' },
  { id: 'month', ar: 'هذا الشهر', en: 'This month' },
  { id: 'custom', ar: 'فترة أخرى', en: 'Custom' },
];

export function presetRange(id, today = todayKey()) {
  if (id === 'week') return { from: shiftDay(today, -6), to: today };
  if (id === 'month') return { from: `${today.slice(0, 8)}01`, to: today };
  return { from: today, to: today };
}

export function presetOf(from, to, today = todayKey()) {
  return PERIOD_PRESETS.find((preset) => {
    if (preset.id === 'custom') return false;
    const range = presetRange(preset.id, today);
    return range.from === from && range.to === to;
  })?.id ?? 'custom';
}

export function makeIdempotencyKey() {
  return window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
