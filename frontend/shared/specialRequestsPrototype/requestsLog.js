// PROTOTYPE ONLY (#244, round 2). Periods for the admin's log («السجلّ»): weeks that start
// on Saturday (the Syrian week, CLDR firstDay for ar-SY) and calendar months, both in
// Damascus time (UTC+3 all year since 2022). The log lists the custom and wholesale
// requests decided in a period (accepted, rejected or closed), with the amounts collected.
//
// A request belongs to the period of its decision; its collected amount is everything
// recorded for it so far, and the period total is the sum of its rows. (Counting the
// period total by payment date instead is an open question for the owner.)

import { PROTOTYPE_NOW, collectedAmount } from './requestsModel.js';

const OFFSET = 3 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const SATURDAY = 6;

/** Damascus wall-clock parts of a UTC instant, read through UTC getters. */
const local = (ms) => new Date(ms + OFFSET);
const fromLocal = (year, month, day) => Date.UTC(year, month, day) - OFFSET;

/**
 * @typedef {{ unit: 'week'|'month', start: number, end: number, key: string }} Period
 * `start` inclusive and `end` exclusive, as epoch ms.
 */

/** The week or month that contains `ms`. */
export function periodOf(ms, unit) {
  const d = local(ms);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  if (unit === 'month') {
    return { unit, start: fromLocal(year, month, 1), end: fromLocal(year, month + 1, 1), key: `${year}-${String(month + 1).padStart(2, '0')}` };
  }
  const back = (d.getUTCDay() - SATURDAY + 7) % 7;
  const start = fromLocal(year, month, d.getUTCDate() - back);
  return { unit, start, end: start + 7 * DAY, key: `w${local(start).toISOString().slice(0, 10)}` };
}

/** The period `steps` before (negative) or after (positive) this one. */
export function shiftPeriod(period, steps) {
  if (period.unit === 'week') return periodOf(period.start + steps * 7 * DAY, 'week');
  const d = local(period.start);
  return periodOf(fromLocal(d.getUTCFullYear(), d.getUTCMonth() + steps, 1), 'month');
}

/**
 * Switching between week and month keeps the date the admin was looking at: the new
 * period contains the old one's last day, or today for the current period.
 */
export function switchUnit(period, unit) {
  return periodOf(Math.min(period.end - 1, PROTOTYPE_NOW.getTime()), unit);
}

export const currentPeriod = (unit) => periodOf(PROTOTYPE_NOW.getTime(), unit);
export const isCurrent = (period) => period.key === currentPeriod(period.unit).key;

/** The earliest period with a decision, so the log does not step back into nothing. */
export function firstPeriod(requests, unit) {
  let first = PROTOTYPE_NOW.getTime();
  for (const request of requests) {
    if (request.decision) first = Math.min(first, Date.parse(request.decision.at));
  }
  return periodOf(first, unit);
}

/** Every period from the first one to now, newest first. */
export function periodsUpToNow(requests, unit) {
  const first = firstPeriod(requests, unit);
  const list = [];
  for (let period = currentPeriod(unit); period.start >= first.start; period = shiftPeriod(period, -1)) list.push(period);
  return list;
}

const dateFormat = (english, options) => new Intl.DateTimeFormat(english ? 'en-GB' : 'ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', ...options });

/** «ديسمبر 2026», or a week «5 – 11 ديسمبر 2026» («28 نوفمبر – 4 ديسمبر 2026» across months). */
export function periodLabel(period, english) {
  if (period.unit === 'month') return dateFormat(english, { month: 'long', year: 'numeric' }).format(period.start);
  return dateFormat(english, { day: 'numeric', month: 'long', year: 'numeric' }).formatRange(period.start, period.end - DAY);
}

/** Shorter label for chart axes and the period rail: «ديسمبر», or the week's first day «5 ديسمبر». */
export function periodShortLabel(period, english) {
  return period.unit === 'month'
    ? dateFormat(english, { month: 'short' }).format(period.start)
    : dateFormat(english, { day: 'numeric', month: 'short' }).format(period.start);
}

export const inPeriod = (iso, period) => {
  const ms = Date.parse(iso);
  return ms >= period.start && ms < period.end;
};

/** The requests decided in this period, newest decision first, with the period's figures. */
export function periodLog(requests, period) {
  const rows = requests
    .filter((request) => request.decision && inPeriod(request.decision.at, period))
    .sort((a, b) => Date.parse(b.decision.at) - Date.parse(a.decision.at));
  let accepted = 0;
  let rejected = 0;
  let closed = 0;
  let agreed = 0;
  let collected = 0;
  for (const request of rows) {
    if (request.decision.kind === 'accepted') {
      accepted += 1;
      agreed += request.decision.price;
      collected += collectedAmount(request);
    } else if (request.decision.kind === 'closed') {
      closed += 1;
    } else {
      rejected += 1;
    }
  }
  return { period, rows, accepted, rejected, closed, agreed, collected };
}

/** Local calendar day of an instant, for grouping a period's rows by day. */
export const dayKey = (iso) => local(Date.parse(iso)).toISOString().slice(0, 10);

export function dayLabel(key, english) {
  return dateFormat(english, { weekday: 'long', day: 'numeric', month: 'long' }).format(Date.parse(`${key}T12:00:00+03:00`));
}

/** The period a `?log-period=` key names (`2026-12`, `w2026-12-05`), kept between the first period and now. */
export function parsePeriodKey(key, requests, fallbackUnit = 'month') {
  let period = null;
  const month = /^(\d{4})-(\d{2})$/.exec(key ?? '');
  const week = /^w(\d{4}-\d{2}-\d{2})$/.exec(key ?? '');
  if (month) period = periodOf(fromLocal(Number(month[1]), Number(month[2]) - 1, 1), 'month');
  else if (week) period = periodOf(Date.parse(`${week[1]}T12:00:00+03:00`), 'week');
  if (!period || Number.isNaN(period.start)) return currentPeriod(fallbackUnit);
  const first = firstPeriod(requests, period.unit);
  if (period.start < first.start) return first;
  if (period.start > currentPeriod(period.unit).start) return currentPeriod(period.unit);
  return period;
}
