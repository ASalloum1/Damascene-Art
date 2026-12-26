import { productCode } from './productCode.mjs';
import { holdsWords } from './searchText.mjs';
import { stockLevel } from './stockLevel.mjs';

// The filters of the products screens live in the address, so a reload, Back or a shared link keeps
// them. A value the page does not know counts as no filter.

/** Every filter of every products tab, cleared, and no opened product. A tab change starts the next tab like this. */
export const NO_PRODUCT_FILTERS = Object.freeze({
  q: undefined, category: undefined, status: undefined, price: undefined, location: undefined, type: undefined,
  product: undefined, productId: undefined, transfer: undefined, transferId: undefined,
});

/** Whether a card has the typed words in its names, number, code or details. */
export function matchesProduct(product, typed) {
  return holdsWords([product.name, product.name_en, String(product.id), productCode(product.id), product.qr_code, product.details], typed);
}

const known = (value, values) => (values.includes(value) ? value : '');

const LOW_PRICE = 200;

/**
 * @param {object} query — the page's address query
 * @param {Array} products — catalog rows with `categoryName` and `locations`
 * @param {{ publishes?: boolean }} role — `publishes`: it shows products online, and sees every location
 */
export function catalogFilters(query, products, { publishes = false } = {}) {
  return {
    q: query.q ?? '',
    category: products.some((product) => (query.category === '__uncategorized__' ? !product.categoryName : product.categoryName === query.category))
      ? query.category ?? '' : '',
    status: known(query.status, ['active', 'low', 'empty', 'hidden', ...(publishes ? ['offline'] : [])]),
    price: known(query.price, ['low', 'high']),
    location: publishes && products.some((product) => product.locations.some((site) => String(site.key) === query.location)) ? query.location : '',
  };
}

/** The pieces of a product, everywhere or in one location. */
export function stockAt(product, location) {
  return location ? product.locations.find((site) => String(site.key) === location)?.quantity ?? 0 : product.stock;
}

/**
 * The one word that says how a product stands. What stops it from being sold comes first.
 *
 * @returns {'hidden'|'empty'|'low'|'offline'|'active'} `offline` is hidden on the site and sold in the shops
 */
export function cardState(product, stock) {
  if (product.status === 'hidden') return 'hidden';
  const level = stockLevel(stock);
  if (level !== 'ok') return level;
  return product.onlineVisible === false ? 'offline' : 'active';
}

function standsAs(product, stock, wanted) {
  const hidden = product.status === 'hidden';
  if (wanted === 'hidden') return hidden;
  if (wanted === 'offline') return product.onlineVisible === false;
  // A product with few pieces is still on sale; its row says that few are left.
  if (wanted === 'active') return !hidden && stock > 0 && product.onlineVisible !== false;
  return !hidden && stockLevel(stock) === wanted;
}

/** The catalog's rows under its filters, in their order. The opened product steps through the same list. */
export function catalogList(products, { q, category, status, price, location }) {
  return products.filter((product) => {
    const stock = stockAt(product, location);
    const member = !location || (product.locations.find((site) => String(site.key) === location)?.stocked ?? stock > 0); // ADR 0043: a 0 row stays
    return member
      && matchesProduct(product, q)
      && (!category || (category === '__uncategorized__' ? !product.categoryName : product.categoryName === category))
      && (!status || standsAs(product, stock, status))
      && (!price || (price === 'low' ? Number(product.price) < LOW_PRICE : Number(product.price) >= LOW_PRICE));
  });
}

/** The stock list's rows, the fewest pieces on top, with the counts of its two filters. */
export function inventoryList(products, { q, status }, lang = 'ar') {
  const rows = products.toSorted((a, b) => a.stock - b.stock || b.id - a.id);
  const low = rows.filter((product) => stockLevel(product.stock) === 'low');
  const empty = rows.filter((product) => stockLevel(product.stock) === 'empty');
  const typed = q.trim().toLocaleLowerCase(lang);
  const listed = ({ low, empty }[status] ?? rows)
    .filter((product) => !typed || `${product.name} ${product.id} QR-${productCode(product.id)} ${product.code ?? ''} ${product.sku ?? ''} ${product.details ?? ''}`
      .toLocaleLowerCase(lang).includes(typed));
  return { listed, counts: { all: rows.length, low: low.length, empty: empty.length } };
}

/** `places` are the ones a role can choose between; a role with one place has no such filter. */
export function inventoryFilters(query, places = []) {
  return {
    q: query.q ?? '', status: known(query.status, ['low', 'empty']) || 'all',
    location: places.some((place) => String(place.id) === query.location) ? query.location : '',
  };
}

/** `types` are the request types the page lists; open requests come first unless the address asks for all. */
export function requestFilters(query, types = ['restock', 'addition', 'modification']) {
  return { type: known(query.type, types) || 'all', status: query.status === 'all' ? 'all' : 'open' };
}
