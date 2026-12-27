import { countryName, countryOptions } from '@shared/countries.mjs';
import type { Lang } from './lang';

/** Names that people type and the list does not have. */
const ALSO: Record<string, string[]> = {
  US: ['أمريكا', 'أميركا', 'America', 'USA'], GB: ['بريطانيا', 'إنكلترا', 'إنجلترا', 'Britain', 'England', 'UK'], AE: ['UAE'], SA: ['KSA'],
  NL: ['Holland'], TR: ['Turkey'], CZ: ['Czech Republic'], CI: ['Ivory Coast'], KP: ['كوريا الديمقراطية'], HU: ['المجر'], CD: ['الكونغو الديمقراطية', 'DR Congo'],
};

/** Without case, accents, vowel marks and hamzas, and with one form for ة and ه, for ى and ي. */
const plain = (text: string) => text.normalize('NFD').replace(/[\p{M}ـ’']/gu, '').toLowerCase().replace(/ٱ/g, 'ا').replace(/ة/g, 'ه').replace(/[ىی]/g, 'ي').replace(/ک/g, 'ك').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const withoutAl = (word: string) => (/^ال../.test(word) ? word.slice(2) : word);
/** A word as it may be typed: «والهرسك», «الهرسك» or «هرسك», and "saint" for the "St." of the list. */
const forms = (word: string) => { if (word === 'st') return [word, 'saint']; const joined = /^وال?../.test(word) ? word.slice(1) : word; return [word, withoutAl(word), joined, withoutAl(joined)]; };

type Name = { whole: string[]; words: string[][] };
const names = new Map<string, Name[]>();
function namesOf(code: string) {
  if (!names.has(code)) names.set(code, [countryName(code, 'ar'), countryName(code, 'en'), ...(ALSO[code] ?? [])].map((name) => {
    const text = plain(name);
    return { whole: [text, withoutAl(text)], words: text.split(' ').map(forms) };
  }));
  return names.get(code)!;
}
/** 0: the name starts with it. 1: each typed word starts a word of the name. */
const rank = (code: string, typed: string) => {
  const all = namesOf(code), words = typed.split(' ');
  if (all.some(({ whole }) => whole.some((name) => name.startsWith(typed)))) return 0;
  return all.some((name) => words.every((word) => name.words.some((form) => form.some((one) => one.startsWith(word))))) ? 1 : null;
};

/** The country codes by name in the page's language, with `first` before them. */
export const countriesFrom = (first: string, lang: Lang): string[] => [first, ...(countryOptions(lang) as { value: string }[]).map(({ value }) => value).filter((code) => code !== first)];

/** The countries whose Arabic or English name fits what was typed, the closest first. */
export function findCountries(codes: string[], text: string) {
  const typed = plain(text);
  if (!typed) return codes;
  const found = closest(codes, typed);
  // «سورية», «فرنسة»: names that the list ends with ا.
  return found.length ? found : closest(codes, typed.replace(/ه(?= |$)/g, 'ا'));
}
function closest(codes: string[], typed: string) {
  const bare = typed.split(' ').map(withoutAl).join(' ');
  return codes.flatMap((code) => { const near = rank(code, typed) ?? (bare === typed ? null : rank(code, bare)); return near === null ? [] : [{ code, near }]; }).sort((a, b) => a.near - b.near).map(({ code }) => code);
}
