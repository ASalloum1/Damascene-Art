import { formatAmount } from '../staffCurrency.mjs';

export function tr(english) {
  return (ar, en) => (english ? en : ar);
}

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

/** Cents → '$1,250' in either language. Null keeps the table’s dash. */
export function formatMoneyCents(cents, english, { signed = false } = {}) {
  if (cents === null || cents === undefined || Number.isNaN(cents)) return '—';
  const sign = cents < 0 ? '−' : (signed && cents > 0 ? '+' : '');
  const body = formatAmount(Math.abs(cents) / 100);
  // Arabic text keeps the amount, its sign and the currency together in one LTR run.
  return english ? `${sign}$${body}` : `\u2066${sign}$${body}\u2069`;
}

export function formatMoney(value, english, options) {
  return formatMoneyCents(toCents(value), english, options);
}

// Day and time texts of the reports; staffDateTime.mjs describes each shape.
export {
  dayHeadingText as formatDay,
  shortDayText as formatShortDay,
  shortDayTimeText as formatDateTime,
  timeText as formatTime,
} from '../staffDateTime.mjs';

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

export function presetRange(id, today) {
  if (id === 'week') return { from: shiftDay(today, -6), to: today };
  if (id === 'month') return { from: `${today.slice(0, 8)}01`, to: today };
  return { from: today, to: today };
}

export function presetOf(from, to, today) {
  if (!from && !to) return 'today';
  if (!today) return null;
  return PERIOD_PRESETS.find((preset) => {
    if (preset.id === 'custom') return false;
    const range = presetRange(preset.id, today);
    return range.from === from && range.to === to;
  })?.id ?? 'custom';
}

export function makeIdempotencyKey() {
  return window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
