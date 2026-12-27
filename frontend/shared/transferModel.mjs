// What somebody may do with a stock transfer, whose turn it is, and the order of the list: what waits for the reader
// first, then what is short or on its way, then what is finished. Every number is the server's. No markup.
import { productCode } from './productCode.mjs';
import { holdsWords } from './searchText.mjs';

const FINISHED = new Set(['received', 'resolved', 'cancelled']);
export const isFinished = (transfer) => FINISHED.has(transfer.status);

/**
 * The steps this reader may take now. The admin speaks for the warehouse and closes every shortage (#243); a manager
 * sends from and counts at their own place, and cancels only what the admin did not direct (16.8).
 *
 * @param {{ admin: true } | { placeId: number }} viewer
 * @returns {{ ship, receive, reportFound, resolveFound, resolveLost, cancel: boolean, reported: number, missing: number }}
 *   `reported`: found by the sender and not approved yet; `missing`: short, and nobody has found it
 */
export function rightsOf(transfer, viewer) {
  const { from, to, status } = transfer;
  const speaksFor = (place) => (viewer.admin ? place.system_key === 'central-warehouse' : place.id === viewer.placeId);
  const short = status === 'shortage';
  // What can still arrive is what nobody has found: the server keeps back the pieces of a report that waits.
  const missing = transfer.receivable_quantity;
  const reported = short ? transfer.outstanding_quantity - missing : 0;
  return {
    ship: speaksFor(from) && status === 'awaiting_sender',
    receive: speaksFor(to) && !transfer.never_left && ['in_transit', 'shortage'].includes(status) && missing > 0,
    reportFound: speaksFor(from) && short && missing > 0,
    resolveFound: Boolean(viewer.admin) && short && reported > 0,
    resolveLost: Boolean(viewer.admin) && short && missing > 0,
    cancel: status === 'awaiting_sender' && (viewer.admin || (speaksFor(from) && !transfer.created_by_admin)),
    reported,
    missing,
  };
}

/**
 * Whether the next step is this reader's. Cancelling is never what a transfer waits for. A shortage waits for its sender,
 * who looks for the pieces, and then for the admin, who approves what was found: writing them off as lost, or taking in
 * what turned up, stays possible but is nobody's next step.
 */
export function isMine(transfer, viewer) {
  const { ship, receive, reportFound, resolveFound } = rightsOf(transfer, viewer);
  return ship || (receive && transfer.status === 'in_transit') || reportFound || resolveFound;
}

/** The moment of the last step, which is since when the next one waits. */
export function lastStepAt(transfer) {
  return transfer.events?.at(-1)?.at ?? transfer.completed_at ?? transfer.shipped_at ?? transfer.created_at ?? null;
}

const GROUPS = {
  mine: (transfer, viewer) => isMine(transfer, viewer),
  moving: (transfer) => ['awaiting_sender', 'in_transit'].includes(transfer.status),
  shortage: (transfer) => transfer.status === 'shortage',
};
export const TRANSFER_GROUPS = [...Object.keys(GROUPS), 'done'];

/** The list's filters as the address says them. */
export const transferFilters = (query) => ({ q: query.q ?? '', status: TRANSFER_GROUPS.includes(query.status) ? query.status : 'all' });

function rank(transfer, viewer) {
  if (isMine(transfer, viewer)) return 0;
  return { shortage: 1, in_transit: 2 }[transfer.status] ?? 3;
}

/**
 * @param {Array} open — every transfer that still goes on
 * @param {{ rows: Array, count: number }} finished — the ones that the server found for these words, the newest first, and how many there are in all
 * @returns {{ listed: Array, counts: object }} what waits longest stands first, and what is finished last
 */
export function transferList(open, finished, viewer, { q = '', status = 'all' }) {
  const time = (transfer) => Date.parse(lastStepAt(transfer)) || 0;
  const rows = open.toSorted((a, b) => rank(a, viewer) - rank(b, viewer) || time(a) - time(b) || a.id - b.id);
  const counts = { all: rows.length + finished.count };
  for (const [key, belongs] of Object.entries(GROUPS)) counts[key] = rows.filter((transfer) => belongs(transfer, viewer)).length;
  counts.done = finished.count;
  // Somebody else may have finished one that the first answer still holds as open: it stands once.
  const ended = new Set(showsFinished(status) ? finished.rows.map(({ id }) => id) : []);
  const listed = rows.filter((transfer) => !ended.has(transfer.id) && (status === 'all' || (status !== 'done' && GROUPS[status](transfer, viewer)))
    && holdsWords([transfer.product_name, productCode(transfer.product_id), transfer.reference, transfer.request_number, transfer.order_number, transfer.from?.name, transfer.to?.name], q));
  return { listed: showsFinished(status) ? [...listed, ...finished.rows] : listed, counts };
}

/** Whether a list with this filter goes on with what is finished. */
export const showsFinished = (status) => ['all', 'done'].includes(status);

/** What became of the pieces, where that is not simply all or nothing: `[['received', 4], ['missing', 2]]`. */
export function transferParts(transfer) {
  const parts = [
    ['received', transfer.received_quantity],
    ['missing', transfer.status === 'shortage' ? transfer.receivable_quantity : 0],
    ['found', transfer.found_reported_quantity],
    ['lost', transfer.lost_quantity],
  ].filter(([, quantity]) => quantity > 0);
  return transfer.received_quantity === transfer.quantity ? [] : parts;
}
