// The requests log's periods and rows (spec #245, #263), over `GET /admin/special-requests/log`.
// The server owns which rows a period lists and its totals (SpecialRequestLogService); this
// file only names periods and days in the site's time zone and sorts the rows for the page.
// A week runs Saturday to Friday; keys are `2026-12` (month) and `w2026-12-05` (week).

const dateFormat = (english, options) => new Intl.DateTimeFormat(english ? 'en-GB' : 'ar-SY-u-nu-latn', { timeZone: 'UTC', ...options });

// The server's ISO boundaries already include the site's local date and offset.
export function periodLabel(period, english) {
  const start = Date.parse(period.start.slice(0, 10));
  if (period.unit === 'month') return dateFormat(english, { month: 'long', year: 'numeric' }).format(start);
  return dateFormat(english, { day: 'numeric', month: 'long', year: 'numeric' }).formatRange(start, Date.parse(period.end.slice(0, 10)) - 1);
}

export const dayLabel = (key, english) => dateFormat(english, { weekday: 'long', day: 'numeric', month: 'long' })
  .format(Date.parse(key));

/** What a row records: received, accepted, rejected, closed or cancelled. */
export function rowKind(row) {
  if (row.event === 'collected') return 'collected';
  if (row.event === 'cancelled') return 'cancelled';
  const kind = row.request?.decision?.kind;
  return kind === 'rejected' || kind === 'closed' ? kind : 'accepted';
}

/** The amount a row shows: received, or the agreed price for an acceptance; null for an ending. */
export function rowAmount(row) {
  const kind = rowKind(row);
  if (kind === 'collected') return row.amount;
  if (kind === 'accepted') return row.request?.decision?.price ?? null;
  return null;
}

/** Rows grouped by day, in the order the server sent them (newest first). */
export function byDay(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = row.businessDate;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups];
}
