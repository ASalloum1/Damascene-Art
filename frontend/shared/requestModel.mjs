// What a product request asks for, how far it is, whose turn it is, and the order of the list (#86, #130, #404). Every
// quantity is the server's. No markup and no words.
import { isLineOpen, isRequestOpen, requestTitle } from './productRequestLabels.js';
import { productCode } from './productCode.mjs';
import { holdsWords } from './searchText.mjs';

export const REQUEST_TYPES = ['restock', 'addition', 'modification'];
export const REQUEST_SORTS = ['newest', 'oldest', 'name'];

/** Everything a line asked for was sent and travels, so nobody has to decide about it now. */
const onItsWay = (line) => line.status === 'partially_fulfilled' && line.remaining_quantity === 0;

/** `moving` stands beside the server's own states: sent in full and not counted yet. */
export const lineState = (line) => (onItsWay(line) ? 'moving' : line.status);

/** Whether a line waits for the stores manager: to find the pieces, to send the rest, or to buy them. */
export const lineNeedsDecision = (line) => isLineOpen(line) && !onItsWay(line);

// The line that needs somebody most speaks for a request with several.
const URGENCY = ['pending', 'partially_fulfilled', 'awaiting_purchase', 'moving', 'fulfilled', 'closed'];

/** @returns {{ state: string, done: number, total: number }} `done` of its `total` lines need nothing any more */
export function requestProgress(item) {
  if (item.type !== 'restock') return { state: item.status, done: 0, total: 1 };
  const lines = item.lines ?? [];
  const states = lines.map(lineState);
  return {
    state: URGENCY.find((state) => states.includes(state)) ?? 'closed',
    done: lines.filter((line) => !isLineOpen(line)).length,
    total: lines.length,
  };
}

/** Whether somebody has to decide about the request now. */
export const needsDecision = (item) => (item.type === 'restock' ? (item.lines ?? []).some(lineNeedsDecision) : isRequestOpen(item));

const text = (value) => String(value ?? '').trim();

/**
 * What a change request would change on the product's card, field by field. Only while it waits: a decided request may
 * already stand on the card.
 *
 * @returns {Array<{ field: 'name'|'price'|'details'|'category'|'photos', from?, to?, added?: number, removed?: number }>}
 */
export function requestChanges(item) {
  const { product, proposal, proposed_category: category } = item;
  if (item.type !== 'modification' || !product || !proposal || !isRequestOpen(item)) return [];
  const changes = [];
  for (const field of ['name', 'price', 'details']) {
    if (proposal[field] === undefined || proposal[field] === null) continue;
    const same = field === 'price' ? Number(proposal.price) === Number(product.price) : text(proposal[field]) === text(product[field]);
    if (!same) changes.push({ field, from: product[field], to: proposal[field] });
  }
  if ('category_id' in proposal && (category?.id ?? null) !== (product.category?.id ?? null)) changes.push({ field: 'category', from: product.category ?? null, to: category ?? null });
  const photos = proposal.gallery?.entries;
  if (photos?.length) {
    changes.push({
      field: 'photos',
      added: photos.filter((photo) => !photo.product_image_id && !photo.removed).length,
      removed: photos.filter((photo) => photo.product_image_id && photo.removed).length,
    });
  }
  return changes;
}

const products = (item) => (item.type === 'restock' ? (item.lines ?? []).map((line) => line.product) : [item.product, item.resolved_product, item.proposal]).filter(Boolean);

/** The number, the names and the codes of a request, and who asked. */
export function matchesRequest(item, typed) {
  return holdsWords([
    item.number, item.store?.name, item.requester?.name,
    ...products(item).flatMap((product) => [product.name, product.id ? `QR-${productCode(product.id)}` : null]),
  ], typed);
}

/** The list's filters as the address says them. Open requests come first unless the address asks for all. */
export function requestFilters(query, types = REQUEST_TYPES) {
  return {
    q: query.q ?? '',
    type: types.includes(query.type) ? query.type : 'all',
    status: query.status === 'all' ? 'all' : 'open',
    sort: REQUEST_SORTS.includes(query.sort) ? query.sort : 'newest',
  };
}

/** The request that the address opens. The bell writes `request`, the work list of a home `requestId`. */
export function openedRequest(requests, query) {
  const id = query.requestId ?? query.request;
  return id === undefined || id === null ? null : requests.find((item) => String(item.id) === String(id)) ?? null;
}

/**
 * One row for a request. By name, one row for each product that is asked for, so what two places ask for stands together.
 *
 * @returns {{ rows: Array<{ key, item, line: object|null }>, items: Array, counts: object }} `items`: the requests in
 *   the order of their rows; `counts` by type, before the search
 */
export function requestList(requests, { q, type, status, sort }, types = REQUEST_TYPES, lang = 'ar') {
  const pool = requests.filter((item) => types.includes(item.type) && (status === 'all' || isRequestOpen(item)));
  const counts = { all: pool.length };
  for (const key of types) counts[key] = pool.filter((item) => item.type === key).length;
  const newest = (a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''));
  const ofType = pool.filter((item) => type === 'all' || item.type === type).toSorted(sort === 'oldest' ? (a, b) => newest(b, a) : newest);
  if (sort !== 'name') {
    const items = ofType.filter((item) => matchesRequest(item, q));
    return { rows: items.map((item) => ({ key: String(item.id), item, line: null })), items, counts };
  }
  const nameOf = ({ item, line }) => line?.product?.name ?? requestTitle(item, lang === 'en');
  // The search looks at the product of the row, not at the others of its request.
  const rows = ofType
    .flatMap((item) => (item.type === 'restock' && item.lines?.length ? item.lines : [null]).map((line) => ({ key: `${item.id}:${line?.id ?? ''}`, item, line })))
    .filter(({ item, line }) => matchesRequest(line ? { ...item, lines: [line] } : item, q))
    .toSorted((a, b) => nameOf(a).localeCompare(nameOf(b), lang));
  return { rows, items: [...new Set(rows.map((row) => row.item))], counts };
}

/** The rows of one page as the server put them in order, in the shape of `requestList`. */
export function requestPage(answer) {
  const items = new Map((answer?.requests ?? []).map((item) => [String(item.id), item]));
  const rows = (answer?.page?.rows ?? []).flatMap(({ request_id: id, line_id: lineId }) => {
    const item = items.get(String(id));
    if (!item) return [];
    return [{ key: lineId === null ? String(id) : `${id}:${lineId}`, item, line: item.lines?.find((line) => line.id === lineId) ?? null }];
  });
  return { rows, items: [...new Set(rows.map((row) => row.item))], counts: answer?.page?.counts ?? {} };
}
