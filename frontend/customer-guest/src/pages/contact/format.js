import { AR_LOCALE } from '../../utils/locale.js';

export const localeFor = (english) => (english ? 'en-GB' : AR_LOCALE);

export function formatNumber(value, english) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString(localeFor(english)) : '';
}

function toDate(iso) {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "11 December 2026" / "11 ديسمبر 2026". */
export function formatLongDate(iso, english) {
  const date = toDate(iso);
  return date ? date.toLocaleDateString(localeFor(english), { day: 'numeric', month: 'long', year: 'numeric' }) : '';
}

/** "2:05 PM" / "2:05 م", the same clock as the staff screens (ADR 0037). */
const timeOf = (date, english) => date.toLocaleTimeString(english ? 'en-US' : AR_LOCALE, { hour: 'numeric', minute: '2-digit' });

/** "2:05 PM" today, "9 Dec" this year, "9 Dec 2025" before. For lists. */
export function formatShortStamp(iso, english) {
  const date = toDate(iso);
  if (!date) return '';
  const now = new Date();
  const locale = localeFor(english);
  if (date.toDateString() === now.toDateString()) {
    return timeOf(date, english);
  }
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString(locale, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

/** "9 Dec, 2:05 PM". For a message's own time. */
export function formatMessageStamp(iso, english) {
  const date = toDate(iso);
  if (!date) return '';
  const locale = localeFor(english);
  const day = date.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  return `${day}${english ? ', ' : '، '}${timeOf(date, english)}`;
}

/** The day a message group starts: "Today", "Yesterday" or the date. */
export function formatDayLabel(iso, english) {
  const date = toDate(iso);
  if (!date) return '';
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return english ? 'Today' : 'اليوم';
  if (date.toDateString() === yesterday.toDateString()) return english ? 'Yesterday' : 'أمس';
  return formatLongDate(iso, english);
}
