import { isLineOpen, isRequestOpen } from './productRequestLabels.js';

/**
 * What was already asked for and has not come yet, by product: open lines of a restock request, and added pieces that
 * wait for a review.
 *
 * @param {Array} requests — product requests as the server lists them
 * @returns {Map<number, Array<{ store: string|null, quantity: number|null }>>}
 */
export function openRestocks(requests) {
  const open = new Map();
  const add = (product, store, quantity) => {
    if (!product?.id) return;
    open.set(product.id, [...(open.get(product.id) ?? []), { store: store?.name ?? null, quantity: quantity ?? null }]);
  };
  for (const request of requests ?? []) {
    if (request.type === 'restock') {
      for (const line of request.lines ?? []) {
        // What is still to come: pieces on their way count, received ones do not.
        const coming = line.quantity === null ? null : line.quantity - (line.received_quantity ?? 0) - (line.closed_quantity ?? 0);
        if (isLineOpen(line)) add(line.product, line.store ?? request.store, coming);
      }
    } else if (request.type === 'addition' && isRequestOpen(request)) add(request.product, request.store, request.quantity);
  }
  return open;
}
