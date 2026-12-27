/** A number with its noun, as Arabic counts: one, two, 3-10, 11 and more. */
export function counted(n: number, lang: 'ar' | 'en', ar: { one: string; two: string; few: string; many: string }, en: [string, string]) {
  if (lang === 'en') return `${n} ${n === 1 ? en[0] : en[1]}`;
  if (n === 1) return ar.one;
  if (n === 2) return ar.two;
  const last = n % 100;
  return `${n} ${last >= 3 && last <= 10 ? ar.few : ar.many}`;
}
export const CUPS = { one: 'فنجان واحد', two: 'فنجانان', few: 'فناجين', many: 'فنجاناً' };
export const PIECES = { one: 'منتج واحد', two: 'منتجان', few: 'منتجات', many: 'منتجاً' };
export const STONES = { one: 'حجر واحد', two: 'حجران', few: 'أحجار', many: 'حجراً' };
export const REVIEWS = { one: 'تقييم واحد', two: 'تقييمان', few: 'تقييمات', many: 'تقييماً' };
export const STARS = { one: 'نجمة واحدة', two: 'نجمتان', few: 'نجوم', many: 'نجمة' };
export const COUNTRIES = { one: 'بلد واحد', two: 'بلدان', few: 'بلدان', many: 'بلداً' };
export const ORDERS = { one: 'طلب واحد', two: 'طلبان', few: 'طلبات', many: 'طلباً' };
