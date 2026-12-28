import type { Lang } from './lang';

const locale = (lang: Lang) => (lang === 'ar' ? 'ar-SY-u-nu-latn' : 'en-GB');
// The store's own calendar, as on its invoices.
const TIME_ZONE = 'Asia/Damascus';
const made = new Map<string, Intl.DateTimeFormat>();
function write(value: string | null | undefined, lang: Lang, options: Intl.DateTimeFormatOptions) {
  const date = new Date(value ?? NaN);
  if (Number.isNaN(date.getTime())) return '';
  const key = lang + JSON.stringify(options);
  if (!made.has(key)) made.set(key, new Intl.DateTimeFormat(locale(lang), { timeZone: TIME_ZONE, ...options }));
  return made.get(key)!.format(date);
}
/** 16 كانون الأول 2026 / 16 December 2026 */
export const dayOf = (value: string | null | undefined, lang: Lang) => write(value, lang, { day: 'numeric', month: 'long', year: 'numeric' });
/** 16 كانون الأول / 16 Dec, where the year is plain from the page */
export const shortDay = (value: string | null | undefined, lang: Lang) => write(value, lang, { day: 'numeric', month: lang === 'ar' ? 'long' : 'short' });
/** A calendar day of the server (YYYY-MM-DD) that belongs to no time zone */
export const calendarDay = (value: string, lang: Lang) => write(value, lang, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** 3:05 م / 3:05 pm */
export const timeOf = (value: string | null | undefined, lang: Lang) => write(value, lang, { hour: 'numeric', minute: '2-digit', hour12: true });
