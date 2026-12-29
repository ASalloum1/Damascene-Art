// The owner's 2026-12-11 ruling (ADR 0037): every number the storefront shows uses 0-9.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';

after(close);
const { money } = await load('lib/money.tsx');
const { toPiece } = await load('lib/api.ts');
const { amountTyped } = await load('lib/field.ts');
const { calendarDay, dayOf, shortDay, timeOf } = await load('lib/date.ts');
const { groupDay, stampOf } = await load('contact/support.ts');

// The owner's 2026-12-23 ruling (#179): one money rule for the whole store.
test('a whole amount has no cents, any other amount has two, and thousands are grouped', () => {
  assert.deepEqual([65, 1310, 1310.5, 1250, 1250.5, 185.5, 0].map(money), ['$65', '$1,310', '$1,310.50', '$1,250', '$1,250.50', '$185.50', '$0']);
});

test('the sign stands before the dollar sign, and never before nothing', () => {
  assert.deepEqual([-10, -1310.5, -2.5, -0.001].map(money), ['−$10', '−$1,310.50', '−$2.50', '$0']);
});

test('an amount with more than two decimals rounds half up to the cent, and is whole when that is', () => {
  assert.deepEqual([1.005, 1999.995, 999.999, 12.344].map(money), ['$1.01', '$2,000', '$1,000', '$12.34']);
});

test('a price arrives as a number, as text or not at all, and always shows', () => {
  const price = (new_price, old_price) => money(toPiece({ new_price, old_price }).price);
  assert.deepEqual([price('185.50', null), price(null, '65.00'), price(1310, 1400), price(null, null)], ['$185.50', '$65', '$1,310', '$0']);
});

test('an amount typed with Arabic digits is the same amount', () => {
  for (const typed of ['\u0668\u0665.\u0665', '\u0668\u0665\u066b\u0665', '85.5', '$ 85.5']) assert.equal(money(Number(amountTyped(typed))), '$85.50', typed);
  assert.equal(money(Number(amountTyped('1,250.00'))), '$1,250');
});

const EASTERN_DIGITS = /[\u0660-\u0669\u06f0-\u06f9]/;
// As the staff screens name the month. The storefront said «أبريل» before (ADR 0037).
const APRIL = 'نيسان';

test('dates keep their Arabic month names and print 0-9', () => {
  const at = '2026-04-03T12:00:00Z';
  assert.deepEqual([dayOf(at, 'ar'), shortDay(at, 'ar'), calendarDay('2026-04-03', 'ar')], [`3 ${APRIL} 2026`, `3 ${APRIL}`, `3 ${APRIL} 2026`]);
  assert.deepEqual([dayOf(at, 'en'), shortDay(at, 'en'), calendarDay('2026-04-03', 'en')], ['3 April 2026', '3 Apr', '3 April 2026']);
  for (let day = 1; day <= 28; day += 1) {
    const other = new Date(Date.UTC(2026, day % 12, day, day % 24, 2 * day)).toISOString();
    for (const text of [dayOf(other, 'ar'), shortDay(other, 'ar'), timeOf(other, 'ar')]) { assert.match(text, /\d/); assert.doesNotMatch(text, EASTERN_DIGITS); }
  }
  assert.deepEqual([null, undefined, '', 'x'].map((nothing) => dayOf(nothing, 'ar')), ['', '', '', '']);
});

test('a day and an hour are those of the store, wherever the customer is', () => {
  assert.equal(dayOf('2026-12-31T21:30:00Z', 'en'), '1 January 2027');
  assert.equal(timeOf('2026-12-31T21:30:00Z', 'en'), '12:30 am');
});

test('a support message shows one 12-hour clock in both languages', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-28T18:00:00Z') });
  const today = '2026-12-28T11:05:00Z', yesterday = '2026-12-27T11:05:00Z';
  assert.deepEqual([stampOf(today, 'en'), stampOf(today, 'ar')], ['2:05 pm', '2:05 م']);
  assert.deepEqual([groupDay(today, 'ar'), groupDay(yesterday, 'ar'), groupDay(yesterday, 'en')], ['اليوم', 'أمس', 'Yesterday']);
  assert.deepEqual([stampOf(yesterday, 'en'), stampOf('2025-12-27T11:05:00Z', 'en')], ['27 Dec', '27 December 2025']);
});
