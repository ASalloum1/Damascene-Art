import { isLineOpen, isRequestOpen } from './productRequestLabels.js';
import { lineState } from './requestModel.mjs';

/**
 * What was already asked for and has not come yet, by product: open lines of a restock request, and added pieces that
 * wait for a review. Each says who asked and how far it is.
 *
 * @param {Array} requests — product requests as the server lists them
 * @returns {Map<number, Array<{ id, number, storeId, store: string|null, quantity: number|null, state: string }>>}
 *   `state` is that of a line (`lineState`), or `review` for added pieces
 */
export function openRestocks(requests) {
  const open = new Map();
  const add = (request, product, store, quantity, state) => {
    if (!product?.id) return;
    open.set(product.id, [...(open.get(product.id) ?? []), {
      id: request.id, number: request.number ?? null, storeId: store?.id ?? null, store: store?.name ?? null, quantity: quantity ?? null, state,
    }]);
  };
  for (const request of requests ?? []) {
    if (request.type === 'restock') {
      for (const line of request.lines ?? []) {
        // What is still to come: pieces on their way count, received ones do not.
        const coming = line.quantity === null ? null : line.quantity - (line.received_quantity ?? 0) - (line.closed_quantity ?? 0);
        if (isLineOpen(line)) add(request, line.product, line.store ?? request.store, coming, lineState(line));
      }
    } else if (request.type === 'addition' && isRequestOpen(request)) add(request, request.product, request.store, request.quantity, 'review');
  }
  return open;
}

const STATES = {
  pending: ['بانتظار المعالجة', 'waiting for action'], partially_fulfilled: ['تلبية جزئية', 'partly fulfilled'],
  awaiting_purchase: ['بانتظار الشراء', 'awaiting purchase'], moving: ['التحويل جارٍ', 'transfer under way'],
  review: ['بانتظار المراجعة', 'waiting for review'],
};

/** How far an open request is, in the words of the requests page. */
export const restockStateText = (state, english) => (STATES[state] ?? STATES.pending)[english ? 1 : 0];

/**
 * Pieces that are moving to a place, by product: a transfer that waits for its sender or is on its way.
 *
 * @param {Array} transfers — as the server lists them
 * @returns {Map<number, Array<{ id, reference, toId, quantity, status }>>}
 */
export function comingTransfers(transfers) {
  const coming = new Map();
  for (const transfer of transfers ?? []) {
    if (!['awaiting_sender', 'in_transit'].includes(transfer.status)) continue;
    const quantity = transfer.status === 'in_transit' ? transfer.outstanding_quantity : transfer.quantity;
    coming.set(transfer.product_id, [...(coming.get(transfer.product_id) ?? []), { id: transfer.id, reference: transfer.reference, toId: transfer.to?.id, quantity, status: transfer.status }]);
  }
  return coming;
}
