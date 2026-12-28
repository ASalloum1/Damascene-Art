// The admin's stock list: every product with what each place holds, judged place by place, because a branch that ran
// out is not helped by a full warehouse. The server gives every number, the total too. No markup.
import { adminLocationRows } from './productImpact.mjs';
import { matchesProduct } from './productFilters.mjs';
import { stockLevel } from './stockLevel.mjs';

/** Each product with its total and its places in their fixed order: `{ id, name, kind, quantity, stocked, available }`. */
export function placeRows(products, stock) {
  const totals = new Map((stock?.products ?? []).map((product) => [product.id, product.total_quantity]));
  const free = new Map((stock?.balances ?? []).map((balance) => [`${balance.store_id}:${balance.product_id}`, balance.available_quantity]));
  return products.map((product) => ({
    ...product,
    stock: totals.get(product.id) ?? 0,
    places: adminLocationRows(stock ?? {}, product.id).map((place) => ({ ...place, available: free.get(`${place.id}:${product.id}`) ?? 0 })),
  }));
}

/** The places that say how a product stands: the chosen one, or each that keeps it. A row at 0 keeps it (ADR 0043). */
const judged = (row, location) => row.places.filter((place) => place.stocked && (!location || String(place.id) === location));

/** The fewest pieces that a place of the product holds; nothing anywhere counts as 0. */
const fewest = (row, location) => Math.min(...judged(row, location).map((place) => place.quantity), Number.POSITIVE_INFINITY);
const lowest = (row, location) => { const least = fewest(row, location); return Number.isFinite(least) ? least : 0; };

export const placeLevel = (row, location) => stockLevel(lowest(row, location));

/**
 * What runs out first stands on top. `low` and `empty` count a product whenever one of its places is there, so a product
 * can be in both.
 */
export function placeList(rows, { q = '', status = 'all', location = '' }) {
  const here = location ? rows.filter((row) => judged(row, location).length) : rows;
  const standing = (row, level) => {
    const places = judged(row, location);
    return places.length ? places.some((place) => stockLevel(place.quantity) === level) : level === 'empty';
  };
  const low = here.filter((row) => standing(row, 'low'));
  const empty = here.filter((row) => standing(row, 'empty'));
  const listed = ({ low, empty }[status] ?? here)
    .filter((row) => matchesProduct(row, q))
    .toSorted((a, b) => lowest(a, location) - lowest(b, location) || a.stock - b.stock || b.id - a.id);
  return { listed, counts: { all: here.length, low: low.length, empty: empty.length } };
}

/**
 * Where a new transfer starts: from the place that can send the most, to the place that was asked for or holds the
 * fewest. The person still chooses the pieces and confirms.
 *
 * @param {{ locations: Array, balances: Array }} stock — as the server lists them
 * @returns {{ sourceId: string, destinationId: string }} empty where there is no such place
 */
export function transferStart({ locations = [], balances = [] }, productId = null, toId = null) {
  const rows = productId === null ? balances : balances.filter((balance) => balance.product_id === Number(productId));
  const sources = rows.filter((balance) => balance.available_quantity > 0 && String(balance.store_id) !== String(toId));
  const source = productId === null ? sources[0] : sources.toSorted((a, b) => b.available_quantity - a.available_quantity)[0];
  const sourceId = source?.store_id ?? locations.find((place) => String(place.id) !== String(toId))?.id;
  const others = locations.filter((place) => place.id !== sourceId);
  const kept = productId === null ? [] : rows.filter((balance) => balance.store_id !== sourceId).toSorted((a, b) => a.quantity - b.quantity);
  const destination = others.find((place) => String(place.id) === String(toId)) ?? others.find((place) => place.id === kept[0]?.store_id) ?? others[0];
  return { sourceId: String(sourceId ?? ''), destinationId: String(destination?.id ?? '') };
}

/** Whether any place but `toId` could send this product now. */
export const canBeSent = (row, toId) => row.places.some((place) => place.available > 0 && String(place.id) !== String(toId));

/** The place a transfer of this row would fill: the chosen one, or the one with the fewest pieces. */
export function neediest(row, location) {
  if (location) return Number(location);
  const places = judged(row).toSorted((a, b) => a.quantity - b.quantity);
  return places.length > 1 ? places[0].id : null;
}
