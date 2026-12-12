// The requests log's periods and rows (spec #245, #263), over `GET /admin/special-requests/log`.
// The server owns which rows a period lists and its totals (SpecialRequestLogService); this
// file only names periods and days in the site's time zone and sorts the rows for the page.
// A week runs Saturday to Friday; keys are `2026-12` (month) and `w2026-12-05` (week).

const ZONE = 'Asia/Damascus';
const DAY = 24 * 60 * 60 * 1000;

const dateFormat = (english, options) => new Intl.DateTimeFormat(english ? 'en-GB' : 'ar-SY-u-nu-latn', { timeZone: ZONE, ...options });

/** The site-calendar date of an instant: `{ year, month, day, weekday }` (weekday 0 = Saturday). */
function siteDate(ms) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' })
      .formatToParts(new Date(ms))
      .map((part) => [part.type, part.value]),
  );
  const weekday = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'].indexOf(parts.weekday);
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), weekday };
}

const pad = (n) => String(n).padStart(2, '0');

/** The key of the week or month holding an instant. */
export function periodKeyAt(ms, unit) {
  const date = siteDate(ms);
  if (unit === 'month') return `${date.year}-${pad(date.month)}`;
  const saturday = new Date(Date.UTC(date.year, date.month - 1, date.day - date.weekday));
  return `w${saturday.getUTCFullYear()}-${pad(saturday.getUTCMonth() + 1)}-${pad(saturday.getUTCDate())}`;
}

/** Switching week ↔ month keeps the period's last day in view (or today, for the current one). */
export function switchUnitKey(period, unit) {
  const end = Math.min(Date.parse(period.end) - 1, Date.now());
  return periodKeyAt(end, unit);
}

/** «كانون الأول 2026», or a week as «5–11 كانون الأول 2026». */
export function periodLabel(period, english) {
  const start = Date.parse(period.start);
  if (period.unit === 'month') return dateFormat(english, { month: 'long', year: 'numeric' }).format(start);
  return dateFormat(english, { day: 'numeric', month: 'long', year: 'numeric' }).formatRange(start, Date.parse(period.end) - DAY);
}

/** Local calendar day of an instant, for grouping a period's rows by day. */
export const dayKey = (iso) => {
  const date = siteDate(Date.parse(iso));
  return `${date.year}-${pad(date.month)}-${pad(date.day)}`;
};

export const dayLabel = (key, english) => dateFormat(english, { weekday: 'long', day: 'numeric', month: 'long' })
  .format(Date.parse(`${key}T12:00:00+03:00`));

/** The time of day only: «05:00 م», "17:00". */
export const timeOf = (iso, english) => dateFormat(english, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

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
    const key = dayKey(row.at);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups];
}

/** Money rows (accepted, received) and the requests that ended without being made. */
export function splitRows(rows) {
  const money = [];
  const endings = [];
  for (const row of rows) (['accepted', 'collected'].includes(rowKind(row)) ? money : endings).push(row);
  return { money, endings };
}
