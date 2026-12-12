// The owner's 2026-12-11 ruling (ADR 0037): every number the app shows uses 0-9.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatCurrency,
  formatDate,
  formatNumber,
  formatTime,
  relativeTime,
  toArabicNum,
  toLatinNum,
} from '../src/utils/formatters.js';

const EASTERN_DIGITS = /[٠-٩۰-۹]/;

test('numbers and currency keep 0-9 and the en-US grouping', () => {
  assert.equal(formatNumber(1245), '1,245');
  assert.equal(formatNumber(1234567.5), '1,234,567.5');
  assert.equal(formatCurrency(125430), '125,430 $');
  assert.equal(formatCurrency(-38.5), '-38.5 $');
  assert.equal(formatNumber(null), '—');
});

test('dates and times keep 0-9 and the Arabic AM/PM words', () => {
  assert.equal(formatDate('2026-04-03T12:00:00'), '03/04/2026');
  assert.equal(formatTime('2026-04-03T10:32:00'), '10:32 ص');
  assert.equal(formatTime('2026-04-03T16:05:00'), '04:05 م');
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
  assert.equal(toArabicNum(4.5), '4.5');
  for (const value of [formatNumber(9876543210), formatCurrency(10), formatDate('2026-12-31T08:00:00'), formatTime('2026-12-31T08:00:00')]) {
    assert.doesNotMatch(value, EASTERN_DIGITS, value);
  }
});
