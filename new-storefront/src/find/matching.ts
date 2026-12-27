import { photo, type Piece } from '../lib/api';
import { nameOf, type Lang } from '../lib/lang';
import type { Match } from './usePhotoSearch';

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

/** What a page shows of a product that looks like the customer's photo. A sold-out one is among them, and has no price to show (#375). */
export type MatchShown = { id: number; name: string; picture: string | null; price: number; inStock: boolean };
/** The search sends a product's Arabic name only: its English name is with the products of the shop, in `known`. */
export function shownOf({ product, matched_image_url: matched }: Match, known: Piece[], lang: Lang): MatchShown {
  const piece = known.find(({ id }) => id === product.id), address = matched ?? product.thumbnail_url;
  return { id: product.id, name: piece ? nameOf(piece, lang) : product.name, picture: address ? photo(address) : null, price: product.price, inStock: product.in_stock };
}
