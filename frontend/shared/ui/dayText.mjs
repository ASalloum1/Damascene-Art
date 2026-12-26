// The days behind a date field: always 2026-12-26 in the code, 26/12/2026 on the screen (ADR 0037).
import { siteParts } from '../staffDateTime.mjs';
import { toLatinNum } from './latin.mjs';

const iso = (year, month, day) => `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;

/** Today at the store, wherever the browser is. */
export function siteToday() {
  const { year, month, day } = siteParts(new Date());
  return `${year}-${month}-${day}`;
}

/** The day after `count` days, before it for a negative count. */
export function moveDay(day, count) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** What somebody typed as a day: 26/12/2026, 26-12-2026, 26.12.2026 or 2026-12-26. Null until it is a whole, real day. */
export function readDay(text) {
  const typed = toLatinNum(text).trim();
  const [, day, month, year] = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4})$/.exec(typed) ?? [];
  const value = year ? iso(year, month, day) : /^\d{4}-\d{2}-\d{2}$/.test(typed) ? typed : null;
  if (!value) return null;
  const date = new Date(`${value}T00:00:00Z`);
  // 31/02 would roll over into March.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? value : null;
}
