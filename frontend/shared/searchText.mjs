import { toLatinDigits } from './toLatinDigits.mjs';

/** One form for typed words and saved words, so «مثمن» finds «مثمّن»: no vowel marks, one alef, yeh and teh, digits 0-9. */
export function searchText(text) {
  return toLatinDigits(String(text ?? ''))
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}
