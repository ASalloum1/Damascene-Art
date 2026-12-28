/** The forms of an Arabic noun after its number: 1, 2, then 3-10, 11-99, and 100, 101, 102, 200. They start again at each hundred. */
type Forms = { one: string; two: string; few: string; many: string; other: string };
const arabic = new Intl.PluralRules('ar-u-nu-latn');

/** A number with its noun, for the nouns that only this site counts. All others are in `countWords` (frontend/shared), with the same rules. */
export function counted(n: number, lang: 'ar' | 'en', ar: Forms, en: [string, string]) {
  const number = n.toLocaleString('en-US');
  if (lang === 'en') return `${number} ${n === 1 ? en[0] : en[1]}`;
  if (n === 1) return ar.one;
  if (n === 2) return ar.two;
  return `${number} ${ar[arabic.select(n) as keyof Forms] ?? ar.other}`;
}
export const CUPS = { one: 'فنجان واحد', two: 'فنجانان', few: 'فناجين', many: 'فنجاناً', other: 'فنجان' };
export const STONES = { one: 'حجر واحد', two: 'حجران', few: 'أحجار', many: 'حجراً', other: 'حجر' };
export const COUNTRIES = { one: 'بلد واحد', two: 'بلدان', few: 'بلدان', many: 'بلداً', other: 'بلد' };
