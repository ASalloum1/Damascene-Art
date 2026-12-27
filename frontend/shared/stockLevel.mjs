/** A product with this many pieces or fewer is low: the number the bell uses too (`NotificationService::LOW_STOCK`). */
export const LOW_STOCK = 5;

/** @returns {'empty'|'low'|'ok'} */
export function stockLevel(stock) {
  if (stock <= 0) return 'empty';
  return stock <= LOW_STOCK ? 'low' : 'ok';
}

// A request whose pieces are already moving, and added pieces that wait for a review, ask nobody to send anything.
const UNANSWERED = new Set(['pending', 'partially_fulfilled', 'awaiting_purchase']);

/**
 * Whether somebody waits for a product at a place: a request of that place that nobody has answered with a transfer, or
 * an open order that misses pieces there. A zero is red only then (#404).
 *
 * @param {Array} [balances] — as the server lists them
 * @param {Map} [requested] — from `openRestocks`
 * @returns {(productId: number, placeId: number) => boolean}
 */
export function waitedFor(balances, requested) {
  const orders = new Set((balances ?? []).filter((balance) => balance.awaited_quantity > 0).map((balance) => `${balance.store_id}:${balance.product_id}`));
  return (productId, placeId) => orders.has(`${placeId}:${productId}`)
    || (requested?.get(productId) ?? []).some((request) => request.storeId === placeId && UNANSWERED.has(request.state));
}

/** The mark of a number: `waited` is an empty place that somebody waits for. */
export const stockMark = (stock, waited) => (stockLevel(stock) === 'empty' && waited ? 'waited' : stockLevel(stock));
