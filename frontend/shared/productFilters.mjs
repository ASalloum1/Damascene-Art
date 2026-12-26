import { productCode } from './productCode.mjs';
import { holdsWords } from './searchText.mjs';

// The filters of the products screens live in the address, so a reload, Back or a shared link keeps
// them. A value the page does not know counts as no filter.

/** Every filter of every products tab, cleared. A tab change starts the next tab without filters. */
export const NO_PRODUCT_FILTERS = Object.freeze({
  q: undefined, category: undefined, status: undefined, price: undefined, location: undefined, type: undefined,
});

/** Whether a card has the typed words in its names, number, code or details. */
export function matchesProduct(product, typed) {
  return holdsWords([product.name, product.name_en, String(product.id), productCode(product.id), product.qr_code, product.details], typed);
}

const known = (value, values) => (values.includes(value) ? value : '');

/**
 * @param {object} query — the page's address query
 * @param {Array} products — catalog rows with `categoryName` and `locations`
 * @param {{ managesCardStatus?: boolean, choosesLocation?: boolean }} role — which filters the role has
 */
export function catalogFilters(query, products, { managesCardStatus = false, choosesLocation = false } = {}) {
  return {
    q: query.q ?? '',
    category: products.some((product) => (query.category === '__uncategorized__' ? !product.categoryName : product.categoryName === query.category))
      ? query.category ?? '' : '',
    status: known(query.status, ['active', 'empty', ...(managesCardStatus ? ['hidden'] : [])]),
    price: known(query.price, ['low', 'high']),
    location: choosesLocation && products.some((product) => product.locations.some((site) => String(site.key) === query.location)) ? query.location : '',
  };
}

export function inventoryFilters(query) {
  return { q: query.q ?? '', status: known(query.status, ['low', 'empty']) || 'all' };
}

/** `types` are the request types the page lists; open requests come first unless the address asks for all. */
export function requestFilters(query, types = ['restock', 'addition', 'modification']) {
  return { type: known(query.type, types) || 'all', status: query.status === 'all' ? 'all' : 'open' };
}
