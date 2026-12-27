// The log's data source (#245 round 5): turns `GET /admin/special-requests/log` into the shape
// round 3's L2 log (RequestsLog3.jsx) reads, so its markup and styles stay as they were. The
// server owns which rows a period lists and its totals (SpecialRequestLogService); a period's
// «المقبوض في الفترة» is the sum of its rows (decision 57).

import { fromApi, requestKind } from '../requestsModel.js';
import { byDay, dayLabel, periodLabel, rowAmount, rowKind } from '../requestsLog.js';

export { byDay, dayLabel, periodLabel };

/** Round 3 asked the period itself; the server says which period is the current one. */
export const isCurrent = (period) => Boolean(period.current);

/** Round 3's type names, by a request's kind. */
const TYPE_KEYS = { custom: 'special_order', wholesale: 'wholesale', restoration: 'restoration' };

/** One API row as a round-3 event: `{ key, kind, at, amount, reason, request }`. */
function toEvent(row, timeZone) {
  const base = fromApi(row.request);
  const request = { ...base, type_key: TYPE_KEYS[requestKind(base)] };
  const kind = rowKind(row);
  const reason = kind === 'cancelled' ? request.cancellation?.reason : request.decision?.reason;
  return { key: `${row.event}:${request.id}:${row.at}`, kind, at: row.at, businessDate: row.business_date, timeZone, amount: rowAmount(row), reason: reason ?? null, request };
}

/**
 * The log answer as RequestsLog3's `log`.
 * @param data the API's `data`: `{ period, periods, totals, pending, rows }`
 * @param onOpen `(id)` opens a request's page
 */
export function fromLogApi(data, { english, onOpen }) {
  const rows = (data.rows ?? []).map((row) => toEvent(row, data.timezone));
  const { totals } = data;
  return {
    english,
    variant: 2,
    period: data.period,
    periods: data.periods,
    rail: data.periods.map((entry) => ({ ...entry, period: entry, rowCount: entry.rows })),
    rows,
    money: rows.filter((event) => event.kind === 'collected' || event.kind === 'accepted'),
    endings: rows.filter((event) => event.kind !== 'collected' && event.kind !== 'accepted'),
    collected: totals.collected,
    received: totals.collected_count,
    accepted: totals.accepted,
    rejected: totals.rejected,
    closed: totals.closed,
    cancelled: totals.cancelled,
    // Still to collect, as of today and from every month (owner, round 5).
    pending: data.pending.amount,
    openRequest: (request) => onOpen(request.id),
  };
}
