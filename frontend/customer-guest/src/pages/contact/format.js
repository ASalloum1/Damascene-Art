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

/** "14:05" today, "9 Dec" this year, "9 Dec 2025" before. For lists. */
export function formatShortStamp(iso, english) {
  const date = toDate(iso);
  if (!date) return '';
  const now = new Date();
  const locale = localeFor(english);
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  }
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString(locale, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

/** "9 Dec, 14:05". For a message's own time. */
export function formatMessageStamp(iso, english) {
  const date = toDate(iso);
  if (!date) return '';
  const locale = localeFor(english);
  const day = date.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  const time = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  return `${day}${english ? ', ' : '، '}${time}`;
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
