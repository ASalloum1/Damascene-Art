import assert from 'node:assert/strict';
import test from 'node:test';
import { axisAmounts, beforePointName, chartRows, columnNames, earlierLabel, monthTicks, periodLabel, pointName, rangeText, reportRows, resultOf, tickName } from './reports/overviewModel.mjs';

const plain = (text) => text.replace(/[\u2066-\u2069]/g, '');
const year = new Date().getFullYear();
const overview = (before, change, more = {}) => ({ points: [{}], sales_count: 3, before: before && { net_amount: '100.00', sales_count: 2, refunds_amount: '0.00', until: null, recorded_from: null, ...before }, change, ...more });

test('the result names the earlier days as people do', () => {
  const say = (before, change, english) => plain(resultOf(overview(before, change), english).text);
  const more = { amount: '12.50', percent: 13 };
  const month = { rule: 'month', from: `${year}-11-01`, to: `${year}-11-27`, until: `${year}-11-27T10:00:00+00:00` };
  assert.equal(say(month, more, false), 'أكثر بـ$12.50 من الأيام نفسها من تشرين الثاني حتى هذه الساعة: $100.');
  assert.equal(say(month, more, true), '$12.50 more than the same days of Nov by this hour: $100.');
  assert.equal(say({ rule: 'month', from: `${year}-11-01`, to: `${year}-11-30` }, { amount: '-5.00', percent: -5 }, false), 'أقل بـ$5 من تشرين الثاني كله: $100.');
  assert.equal(say({ rule: 'weekday', from: '2026-12-20', to: '2026-12-20', until: '2026-12-20T10:00:00+00:00' }, more, false), 'أكثر بـ$12.50 من الأحد الماضي حتى هذه الساعة: $100.');
  assert.equal(say({ rule: 'days', from: `${year}-12-14`, to: `${year}-12-20` }, { amount: '0.00', percent: 0 }, false), 'مثل الأيام الـ7 السابقة، 14–20 كانون الأول: $100.');
});

test('the last earlier day says until when it was counted, and the others do not', () => {
  const before = { from: `${year}-11-01`, to: `${year}-11-27`, until: `${year}-11-26T23:40:00+00:00` };
  const name = (day, more, english = false) => plain(beforePointName('day', { before_key: `${year}-11-${day}` }, { ...before, ...more }, english));
  assert.equal(name('26'), pointName('day', `${year}-11-26`, before.to, false));
  assert.match(name('27'), / حتى 02:40 ص$/);
  assert.match(name('27', {}, true), / until 02:40 AM$/);
  assert.equal(name('27', { until: null }), pointName('day', `${year}-11-27`, before.to, false));
});

test('it says honestly when there is nothing to compare with', () => {
  assert.deepEqual(resultOf(overview(null, null), false), { kind: 'none', percent: null, text: 'لا مبيعات مسجّلة قبل هذه الفترة، فلا مقارنة.' });
  assert.match(resultOf(overview(null, null, { points: [] }), true).text, /too long to compare/);
  const late = resultOf(overview({ rule: 'month', from: `${year}-11-01`, to: `${year}-11-30`, recorded_from: `${year}-11-10` }, { amount: '5.00', percent: 5 }), false);
  assert.match(late.text, /أول مبيعة مسجّلة في 10 تشرين الثاني، فالفترة السابقة ناقصة/);
  const quiet = resultOf(overview({ rule: 'weekday', from: '2026-12-20', to: '2026-12-20', until: 'now', net_amount: '0.00', sales_count: 0 }, { amount: '9.00', percent: null }), false);
  assert.deepEqual(quiet, { kind: 'more', percent: null, text: 'لا مبيعات في الأحد الماضي حتى هذه الساعة.' });
});

test('a point is an hour, a day or a week', () => {
  assert.equal(pointName('hour', `${year}-12-27 13:00`, '', false), '1 م');
  assert.equal(pointName('day', `${year}-12-27`, '', true), '27 Dec');
  assert.equal(pointName('week', `${year}-12-22`, `${year}-12-26`, false), '22–26 كانون الأول');
  assert.equal(tickName('day', '2026-12-27', 7, false), 'الأحد');
  assert.equal(tickName('day', '2026-12-07', 27, false), '7');
  assert.equal(rangeText('2024-12-28', '2025-01-03', true), '28 Dec 2024 – 3 Jan 2025');
  assert.equal(earlierLabel({ rule: 'month', from: `${year}-11-01`, to: `${year}-11-27` }, false), 'تشرين الثاني');
  assert.equal(earlierLabel({ rule: 'month', from: '2024-12-01', to: '2024-12-31' }, false), 'كانون الأول 2024');
});

test('the period is called today, its month or its days', () => {
  const today = `${year}-12-27`;
  assert.equal(periodLabel({ from: today, to: today, today }, null, false), 'اليوم');
  assert.equal(periodLabel({ from: `${year}-12-01`, to: today, today }, { rule: 'month' }, false), 'كانون الأول');
  assert.equal(periodLabel({ from: `${year}-12-21`, to: today, today }, { rule: 'days' }, true), '21–27 Dec');
});

test('a range over New Year names both years, and is too long for the head of a column', () => {
  const [from, to] = [`${year - 1}-12-27`, `${year}-12-27`];
  const before = { rule: 'days', from: `${year - 2}-12-26`, to: `${year - 1}-12-26` };
  assert.equal(rangeText(from, to, false), `27 كانون الأول ${year - 1} – 27 كانون الأول ${year}`);
  assert.deepEqual(columnNames({ from, to, today: to }, before, false), ['هذه الفترة', 'الفترة السابقة']);
  assert.deepEqual(columnNames({ from, to, today: to }, null, true), ['This period', null]);
  const week = { from: `${year}-12-21`, to: `${year}-12-27`, today: to };
  assert.deepEqual(columnNames(week, { rule: 'days', from: `${year}-12-14`, to: `${year}-12-20` }, true), ['21–27 Dec', '14–20 Dec']);
});

test('under the weeks of a year stand its months, one name for each', () => {
  const weeks = (count) => Array.from({ length: count }, (_, index) => ({ key: new Date(Date.UTC(2025, 11, 27 + index * 7)).toISOString().slice(0, 10) }));
  const year53 = weeks(53);
  const ticks = monthTicks('week', year53);
  assert.equal(ticks.length, 13);
  assert.deepEqual(ticks.slice(0, 3).map((index) => tickName('week', year53[index].key, 53, true)), ['Dec', 'Jan', 'Feb']);
  assert.equal(monthTicks('week', weeks(10)), undefined);
  assert.equal(tickName('week', '2026-10-05', 10, true), '5 Oct');
  assert.equal(monthTicks('day', weeks(53)), undefined);
});

test('the amounts beside the chart are round, few, and reach over the highest point', () => {
  assert.deepEqual(axisAmounts(11990), [0, 5000, 10000, 15000]);
  assert.deepEqual(axisAmounts(8000), [0, 2000, 4000, 6000, 8000]);
  assert.deepEqual(axisAmounts(0), [0, 1]);
});

test('refunds go under the line, and a day that has not been stays empty', () => {
  assert.deepEqual(chartRows([
    { sales_amount: '10.50', refunds_amount: '2.00', before_sales_amount: '4.00' },
    { sales_amount: null, refunds_amount: null, before_sales_amount: '1.00' },
  ]), [{ index: 0, sales: 10.5, refunds: -2, before: 4 }, { index: 1, sales: null, refunds: 0, before: 1 }]);
});

test('the rows of some days, sales and refunds together, the latest first', () => {
  const report = {
    sales: [{ id: 1, channel: 'online', business_date: '2026-12-01', sold_at: '2026-12-01T09:00:00+00:00' }, { id: 1, channel: 'in_store', business_date: '2026-12-02', sold_at: '2026-12-02T09:00:00+00:00' }],
    returns: [{ id: 1, channel: 'online', business_date: '2026-12-02', refunded_at: '2026-12-02T10:00:00+00:00', reference: null, order_number: 'ORD-1' }],
  };
  assert.deepEqual(reportRows(report).map((row) => row.id), ['refund-online-1', 'sale-in_store-1', 'sale-online-1']);
  assert.deepEqual(reportRows(report, { from: '2026-12-01', to: '2026-12-01' }).map((row) => row.id), ['sale-online-1']);
  assert.deepEqual(reportRows(report, { refundsOnly: true }).map((row) => row.reference), ['ORD-1']);
});
