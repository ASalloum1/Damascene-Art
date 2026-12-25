import type { Piece } from '../lib/api';

/** Letters as people type them: أ إ آ are ا, ة is ه, ى is ي; without vowel signs, and capitals are small letters. */
const plainly = (text: string) => text.toLowerCase().replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

/**
 * Every word of the search stands somewhere in the product's names or its category's, in Arabic or English. The server compares the
 * whole search with the Arabic names only, letter by letter, so «box», «صندوق صدف» and «علبه» find nothing there.
 */
export function fits({ name, english_name, category }: Piece, search: string) {
  const all = plainly([name, english_name, category?.name, category?.english_name].filter(Boolean).join(' '));
  return plainly(search).split(/\s+/).filter(Boolean).every((word) => all.includes(word) || (word.startsWith('ال') && word.length > 4 && all.includes(word.slice(2))));
}
