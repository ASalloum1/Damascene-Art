// PROTOTYPE ONLY (#244, round 2). Periods for the admin's log («السجلّ»): weeks that start
// on Saturday (the Syrian week, CLDR firstDay for ar-SY) and calendar months, both in
// Damascus time (UTC+3 all year since 2022).
//
// Round 3 (owner, 57): a row is an event, not a request. A request appears in every period
// where something happened to it: its acceptance in the acceptance period, the amount
// received in the period it was received (at «تم التسليم», #263), and its rejection, closing
// or cancelling in that period. So each period's figures are the sums of its own rows.

import { PROTOTYPE_NOW } from './requestsModel.js';

/** Money events (acceptance, amount received) and endings (rejected, closed, cancelled). */
export const MONEY_EVENTS = ['collected', 'accepted'];
export const ENDING_EVENTS = ['rejected', 'closed', 'cancelled'];

/**
 * Everything that happened to one request that the log shows.
 * @returns {{ key: string, kind: string, at: string, amount: number | null, reason: string | null, request: object }[]}
 */
export function requestEvents(request) {
  const events = [];
  const add = (kind, at, fields = {}) => {
    if (at) events.push({ key: `${request.key}:${kind}:${at}`, kind, at, amount: null, reason: null, request, ...fields });
  };
  const { decision } = request;
  if (decision?.kind === 'accepted') add('accepted', decision.at, { amount: decision.price });
  if (decision?.kind === 'rejected' || decision?.kind === 'closed') add(decision.kind, decision.at, { reason: decision.reason ?? null });
  for (const payment of request.payments ?? []) add('collected', payment.at, { amount: payment.amount });
  if (request.status === 'cancelled') add('cancelled', request.cancellation?.at, { reason: request.cancellation?.reason ?? null });
  return events;
}

export const allEvents = (requests) => requests.flatMap(requestEvents);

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

/** The earliest period with an event, so the log does not step back into nothing. */
export function firstPeriod(requests, unit) {
  let first = PROTOTYPE_NOW.getTime();
  for (const event of allEvents(requests)) first = Math.min(first, Date.parse(event.at));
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

/**
 * The period's events, newest first, and its figures, each the sum of its rows:
 * `collected` (amounts received), `accepted` and `agreed` (acceptances and their prices),
 * `rejected`, `closed`, `cancelled`. `money` and `endings` split the rows for the log.
 */
export function periodLog(requests, period) {
  const rows = allEvents(requests)
    .filter((event) => inPeriod(event.at, period))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const figures = { collected: 0, accepted: 0, agreed: 0, rejected: 0, closed: 0, cancelled: 0, received: 0 };
  for (const event of rows) {
    if (event.kind === 'collected') {
      figures.collected += event.amount;
      figures.received += 1;
    } else if (event.kind === 'accepted') {
      figures.accepted += 1;
      figures.agreed += event.amount;
    } else {
      figures[event.kind] += 1;
    }
  }
  return {
    period,
    rows,
    money: rows.filter((event) => MONEY_EVENTS.includes(event.kind)),
    endings: rows.filter((event) => ENDING_EVENTS.includes(event.kind)),
    ...figures,
  };
}

/** Groups events by their Damascus calendar day, newest day first (rows are already sorted). */
export function byDay(events) {
  const groups = new Map();
  for (const event of events) {
    const key = dayKey(event.at);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(event);
  }
  return [...groups];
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
