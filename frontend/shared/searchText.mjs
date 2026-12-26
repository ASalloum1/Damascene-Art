import { toLatinDigits } from './toLatinDigits.mjs';

/** One form for typed words and saved words, so «مثمن» finds «مثمّن»: no vowel marks, one alef, yeh and teh, digits 0-9, and no # before a number. */
export function searchText(text) {
  return toLatinDigits(String(text ?? ''))
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640#]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

/** Whether every typed word stands somewhere in the texts, in any order. Nothing typed is in every text. */
export function holdsWords(texts, typed) {
  const words = searchText(typed).trim().split(/\s+/);
  const saved = searchText(texts.filter(Boolean).join(' '));
  return words.every((word) => saved.includes(word));
}

const phoneDigits = (text) => searchText(text).replace(/\D/g, '').replace(/^(00)?963/, '0');

/** Whether one of the phones has the typed digits. A phone is typed with or without spaces and the country code. Fewer than 4 digits say nothing. */
export function holdsPhone(phones, typed) {
  if (!/^[\d\s()+-]+$/.test(searchText(typed).trim())) return false;
  const digits = phoneDigits(typed);
  return digits.length >= 4 && phones.some((phone) => phoneDigits(phone).includes(digits));
}
