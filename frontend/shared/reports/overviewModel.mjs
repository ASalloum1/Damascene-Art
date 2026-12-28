// What the sales report says about its period and the one before it. The server gives every amount and every change
// (SalesOverviewService); here they only get their words. No markup.
import { hourText } from '../home/homeModel.mjs';
import { formatCurrency } from '../staffCurrency.mjs';
import { shortDayText, siteParts, timeText, weekdayText } from '../staffDateTime.mjs';

const tr = (english) => (ar, en) => (english ? en : ar);
export const moneyOf = (amount) => (amount === null || amount === undefined ? '—' : formatCurrency(Number(amount)));
/** What went out reads with its minus; nothing stays a plain zero. */
export const outMoneyOf = (amount) => moneyOf(Number(amount) ? -Number(amount) : amount);

const noon = (key) => new Date(`${key}T12:00:00Z`);
function plusDays(key, days) {
  const date = noon(key);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
const daysIn = (from, to) => Math.round((noon(to) - noon(from)) / 86_400_000) + 1;
const yearIfOther = (key) => (key.slice(0, 4) === siteParts(new Date()).year ? '' : ` ${key.slice(0, 4)}`);
const monthName = (key, english) => shortDayText(key, english).replace(/^\d+\s+/, '') + yearIfOther(key);
const lastOfMonth = (key) => plusDays(key, 1).slice(0, 7) !== key.slice(0, 7);

/**
 * «1–27 كانون الأول», «28 تشرين الثاني – 4 كانون الأول», or one day. A year that is not this one is named, and both
 * years of a range over New Year.
 */
export function rangeText(from, to, english) {
  if (from.slice(0, 4) !== to.slice(0, 4)) return [from, to].map((key) => `${shortDayText(key, english)} ${key.slice(0, 4)}`).join(' – ');
  const end = `${shortDayText(to, english)}${yearIfOther(to)}`;
  if (from === to) return end;
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}–${end}`;
  return `${shortDayText(from, english)} – ${end}`;
}

/** The last day of a point: itself, or the end of its week. */
export const pointEnd = (step, key, to) => (step === 'week' && key ? [plusDays(key, 6), to].sort()[0] : key);

/** The name of one point: «9 ص», «27 كانون الأول», «1–7 أيلول». */
export function pointName(step, key, to, english) {
  if (!key) return '—';
  if (step === 'hour') return hourText(Number(key.slice(11, 13)), english);
  return rangeText(key, pointEnd(step, key, to), english);
}

const keyOf = (point) => point.key ?? point.before_key;
const MONTHS_FROM = 18;

/** The points that are named under the chart when a name for each week would be too many: the first of every month. */
export function monthTicks(step, points) {
  if (step !== 'week' || points.length < MONTHS_FROM) return undefined;
  return points.flatMap((point, index) => (index && keyOf(point).slice(0, 7) === keyOf(points[index - 1]).slice(0, 7) ? [] : [index]));
}

/** The same point under the chart, where there is room for one word only. */
export function tickName(step, key, days, english) {
  if (!key) return '';
  if (step === 'hour') return hourText(Number(key.slice(11, 13)), english);
  if (step === 'week') return days < MONTHS_FROM ? shortDayText(key, english) : shortDayText(key, english).replace(/^\d+\s+/, '');
  return days <= 8 ? weekdayText(key, english) : String(Number(key.slice(8)));
}

/** The earlier period in words, as the end of a sentence: «الأيام نفسها من تشرين الثاني». */
export function earlierName(before, english) {
  const t = tr(english);
  const { rule, from, to, until } = before;
  if (rule === 'weekday') {
    const day = weekdayText(from, english);
    return until
      ? t(`${day} الماضي حتى هذه الساعة`, `last ${day} by this hour`)
      : t(`${day} الذي قبله، ${rangeText(from, to, english)}`, `the ${day} before, ${rangeText(from, to, english)}`);
  }
  if (rule === 'month') {
    const month = monthName(from, english);
    if (lastOfMonth(to) && !until) return t(`${month} كله`, `all of ${month}`);
    return t(`الأيام نفسها من ${month}${until ? ' حتى هذه الساعة' : ''}`, `the same days of ${month}${until ? ' by this hour' : ''}`);
  }
  const days = daysIn(from, to);
  return t(`${days === 2 ? 'اليومين السابقين' : `الأيام الـ${days} السابقة`}، ${rangeText(from, to, english)}${until ? ' حتى هذه الساعة' : ''}`, `the ${days} days before, ${rangeText(from, to, english)}${until ? ' by this hour' : ''}`);
}

/** The earlier day or week beside a point. The last one of a running period stops at this hour, as the period itself does. */
export function beforePointName(step, point, before, english) {
  const name = pointName(step, point.before_key, before.to, english);
  return before.until && pointEnd(step, point.before_key, before.to) === before.to
    ? tr(english)(`${name} حتى ${timeText(before.until, false)}`, `${name} until ${timeText(before.until, true)}`)
    : name;
}

/** The short name of the earlier period, for a legend and a column. */
export function earlierLabel(before, english) {
  const t = tr(english);
  if (before.rule === 'weekday') return t(`${weekdayText(before.from, english)} السابق`, `The ${weekdayText(before.from, english)} before`);
  if (before.rule === 'month') return monthName(before.from, english);
  return rangeText(before.from, before.to, english);
}

/**
 * The result of the period in one sentence, with its percentage where the earlier net has one.
 * `kind`: 'more' | 'less' | 'same', or 'none' when there is nothing to compare with.
 */
export function resultOf(overview, english) {
  const t = tr(english);
  const { before, change } = overview;
  if (!before || !change) {
    return {
      kind: 'none', percent: null,
      text: overview.points.length || !overview.sales_count
        ? t('لا مبيعات مسجّلة قبل هذه الفترة، فلا مقارنة.', 'No sales were recorded before this period, so there is nothing to compare with.')
        : t('الفترة أطول من أن تُقارَن. اختر سنتين أو أقل.', 'This period is too long to compare. Choose two years or less.'),
    };
  }
  const name = earlierName(before, english);
  const late = before.recorded_from
    ? t(` أول مبيعة مسجّلة في ${rangeText(before.recorded_from, before.recorded_from, false)}، فالفترة السابقة ناقصة.`, ` The first recorded sale is of ${rangeText(before.recorded_from, before.recorded_from, true)}, so the earlier period is not whole.`)
    : '';
  if (!before.sales_count && !Number(before.refunds_amount)) {
    return { kind: 'more', percent: null, text: t(`لا مبيعات في ${name}.`, `No sales in ${name}.`) + late };
  }
  const amount = Number(change.amount);
  const kind = amount > 0 ? 'more' : amount < 0 ? 'less' : 'same';
  const earlier = moneyOf(before.net_amount);
  const text = kind === 'same'
    ? t(`مثل ${name}: ${earlier}.`, `The same as ${name}: ${earlier}.`)
    : t(
      `${kind === 'more' ? 'أكثر' : 'أقل'} بـ${moneyOf(Math.abs(amount))} من ${name}: ${earlier}.`,
      `${moneyOf(Math.abs(amount))} ${kind === 'more' ? 'more' : 'less'} than ${name}: ${earlier}.`,
    );
  return { kind, percent: change.percent, text: text + late };
}

/** The points as the chart reads them: numbers of dollars, what was refunded under the line. */
export function chartRows(points) {
  return points.map((point, index) => ({
    index,
    sales: point.sales_amount === null ? null : Number(point.sales_amount),
    refunds: Number(point.refunds_amount) ? -Number(point.refunds_amount) : 0,
    before: point.before_sales_amount === null ? null : Number(point.before_sales_amount),
  }));
}

/** The amounts beside the chart: from zero up in at most four even steps, the last one over the highest point. */
export function axisAmounts(highest) {
  if (!(highest > 0)) return [0, 1];
  const rough = highest / 4;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((part) => part * size).find((part) => part >= rough);
  return Array.from({ length: Math.ceil(highest / step - 1e-9) + 1 }, (_, index) => index * step);
}

/** The sales and the refunds of a report as one list, the latest first. `from` and `to` keep some days of it. */
export function reportRows(report, { from, to, refundsOnly = false } = {}) {
  const inside = (row) => (!from || row.business_date >= from) && (!to || row.business_date <= to);
  const sales = refundsOnly ? [] : (report.sales ?? []).map((row) => ({ ...row, id: `sale-${row.channel}-${row.id}`, recordId: row.id, kind: 'sale', at: row.sold_at }));
  const refunds = (report.returns ?? []).map((row) => ({ ...row, id: `refund-${row.channel}-${row.id}`, recordId: row.id, kind: 'refund', at: row.refunded_at, reference: row.reference ?? row.order_number }));
  return [...sales, ...refunds].filter(inside).sort((a, b) => new Date(b.at) - new Date(a.at));
}

/** What this period is called over its own figures: «اليوم», «كانون الأول», or its days. */
export function periodLabel(period, before, english) {
  const { from, to, today } = period;
  if (from === to && to === today) return tr(english)('اليوم', 'Today');
  return before?.rule === 'month' ? monthName(from, english) : rangeText(from, to, english);
}

/** The two periods over their columns. Days of two months are too long for a column: the chart's legend has them. */
export function columnNames(period, before, english) {
  const t = tr(english);
  const names = [periodLabel(period, before, english), before ? earlierLabel(before, english) : null];
  if (!names.some((name) => name?.includes(' – '))) return names;
  return [t('هذه الفترة', 'This period'), before ? t('الفترة السابقة', 'Period before') : null];
}
