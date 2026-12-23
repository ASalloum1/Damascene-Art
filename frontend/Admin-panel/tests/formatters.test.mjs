// The owner's 2026-12-11 ruling (ADR 0037): every number the app shows uses 0-9.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatCurrency,
  formatDate,
  formatNumber,
  formatTime,
  relativeTime,
  toLatinNum,
} from '../src/utils/formatters.js';
import { withDollarSign } from '../../shared/staffCurrency.mjs';
import { formatMoney, formatSignedMoney } from '../../shared/dailyWorkbenchHelpers.mjs';

const EASTERN_DIGITS = /[٠-٩۰-۹]/;

test('numbers and currency keep 0-9 and the en-US grouping', () => {
  assert.equal(formatNumber(1245), '1,245');
  assert.equal(formatNumber(1234567.5), '1,234,567.5');
  assert.equal(formatCurrency(125430), '$125,430');
  assert.equal(formatCurrency(-38.5), '−$38.50');
  assert.equal(formatNumber(null), '—');
});

// Owner money rule (2026-12-16/17): whole amounts stay whole ($65), any other amount shows exactly two decimals.
test('currency keeps whole amounts whole and gives every other amount two decimals', () => {
  assert.equal(formatCurrency(65), '$65');
  assert.equal(formatCurrency('65.00'), '$65');
  assert.equal(formatCurrency(0), '$0');
  assert.equal(formatCurrency(85.5), '$85.50');
  assert.equal(formatCurrency('85.5'), '$85.50');
  assert.equal(formatCurrency(185.5), '$185.50');
  assert.equal(formatCurrency(1420.5), '$1,420.50');
  assert.equal(formatCurrency(12.345), '$12.35');
  assert.equal(formatCurrency(-10), '−$10');
  assert.equal(formatCurrency(-10.5), '−$10.50');
  assert.equal(formatCurrency(-0.25), '−$0.25');
});

test('currency shows a dash for a missing or non-numeric amount', () => {
  for (const value of [null, undefined, NaN, 'abc']) assert.equal(formatCurrency(value), '—');
});

test('signed staff amounts keep the sign before the dollar', () => {
  assert.equal(withDollarSign('-1,420.50'), '−$1,420.50');
  assert.equal(withDollarSign('185.50'), '$185.50');
  assert.equal(formatSignedMoney(5.5), '+$5.50');
  assert.equal(formatSignedMoney(5), '+$5');
  assert.equal(formatSignedMoney(-10.5), '−$10.50');
});

test('currency matches the daily workbench money format for the same amount', () => {
  for (const value of [0, 5, 65, 85.5, 185.5, 1420.5, 12.345, -10, -10.5, 125430]) {
    assert.equal(formatCurrency(value), formatMoney(value));
  }
});

test('dates and times keep 0-9 and the Arabic AM/PM words', () => {
  assert.equal(formatDate('2026-04-03T12:00:00+03:00'), '03/04/2026');
  assert.equal(formatTime('2026-04-03T10:32:00+03:00'), '10:32 ص');
  assert.equal(formatTime('2026-04-03T16:05:00+03:00'), '04:05 م');
  assert.equal(formatTime('2026-04-03T16:05:00+03:00', true), '04:05 PM');
});

// Owner decision D12 (#179): staff dates follow the store's clock, not the browser's.
test('dates and times stay in the store time zone when the browser is elsewhere', () => {
  const browserZone = process.env.TZ;
  try {
    for (const zone of ['America/New_York', 'Pacific/Auckland']) {
      process.env.TZ = zone;
      assert.equal(formatDate('2026-04-02T21:05:00Z'), '03/04/2026');
      assert.equal(formatTime('2026-04-02T21:05:00Z'), '12:05 ص');
      assert.equal(formatDate('2026-04-03'), '03/04/2026');
    }
  } finally {
    if (browserZone === undefined) delete process.env.TZ;
    else process.env.TZ = browserZone;
  }
});

test('relative times keep their Arabic wording with 0-9', () => {
  const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
  assert.equal(relativeTime(ago(5)), 'منذ 5 دقائق');
  assert.equal(relativeTime(ago(25)), 'منذ 25 دقيقة');
  assert.equal(relativeTime(ago(5 * 60)), 'منذ 5 ساعات');
  assert.equal(relativeTime(ago(14 * 60)), 'منذ 14 ساعة');
});

test('digit helpers turn any Eastern Arabic or Persian digit into 0-9', () => {
  assert.equal(toLatinNum(2026), '2026');
  assert.equal(toLatinNum('١٢٫٥ / ۵'), '12٫5 / 5');
  for (const value of [formatNumber(9876543210), formatCurrency(10), formatDate('2026-12-31T08:00:00Z'), formatTime('2026-12-31T08:00:00Z')]) {
    assert.doesNotMatch(value, EASTERN_DIGITS, value);
  }
});
