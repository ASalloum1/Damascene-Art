import { searchText } from '../../../shared/searchText.mjs';

/** What was typed, without the spaces around it. A whole product code at its end is meant alone: a slow scanner types behind what is there. */
export function typedWords(text) {
  const words = text.trim();
  return /QR-DA-\d{3,}$/i.exec(words)?.[0] ?? words;
}

/**
 * The products to show for a typed text. The ones already here answer at once, and also without vowel marks or by
 * code; the server, which compares names letter by letter, adds what is out of stock and knows today's quantities.
 *
 * @param {object[]} catalog — the products the page holds
 * @param {object[]} answer — what the server found for this very text
 */
export function matchingProducts(catalog, answer, typed) {
  if (!typed) return catalog;
  const fresh = new Map(answer.map((product) => [product.id, product]));
  const text = searchText(typed);
  const here = catalog.filter((product) => searchText(`${product.name} ${product.qr_code ?? ''}`).includes(text));
  const shown = new Set(here.map((product) => product.id));
  return [...here.map((product) => fresh.get(product.id) ?? product), ...answer.filter((product) => !shown.has(product.id))];
}

/** The product that Enter means: the only match, or the one whose name or code was typed in full. Otherwise null. */
export function meantProduct(products, typed) {
  if (products.length === 1) return products[0];
  const text = searchText(typed);
  const exact = products.filter((product) => [product.name, product.qr_code ?? ''].some((name) => searchText(name) === text));
  return exact.length === 1 ? exact[0] : null;
}
