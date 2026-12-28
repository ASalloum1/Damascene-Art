// The log's answer (`GET /admin/special-requests/log`) as the page reads it. The server owns which rows a period lists and
// its totals (SpecialRequestLogService); a period's «المقبوض في الفترة» is the sum of its rows (decision 57).

import { fromApi } from '../requestsModel.js';
import { rowAmount, rowKind } from '../requestsLog.js';

/** One API row as an event: `{ key, kind, at, amount, reason, request }`. */
function toEvent(row, timeZone) {
  const request = fromApi(row.request);
  const kind = rowKind(row);
  const reason = kind === 'cancelled' ? request.cancellation?.reason : request.decision?.reason;
  return { key: `${row.event}:${request.id}:${row.at}`, kind, at: row.at, timeZone, amount: rowAmount(row), reason: reason ?? null, request };
}

/** @param data the API's `data`: `{ period, periods, totals, pending, rows, timezone }` */
export function fromLogApi(data) {
  const rows = (data.rows ?? []).map((row) => toEvent(row, data.timezone));
  const { totals } = data;
  return {
    period: data.period,
    periods: data.periods,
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
  };
}
