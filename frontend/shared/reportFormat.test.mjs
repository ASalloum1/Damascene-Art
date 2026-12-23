import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDateTime, formatDay, formatMoney, formatMoneyCents, formatShortDay, formatTime, presetOf } from './reports/reportFormat.js';
import { formatTreasuryTimestamp, siteTimestampParts } from './reports/siteTimestamp.js';

test('a dated dashboard link waits for the site calendar before selecting a preset', () => {
  const date = '2026-12-16';
  assert.equal(presetOf(date, date, undefined), null);
  assert.equal(presetOf(date, date, date), 'today');
  assert.equal(presetOf(date, date, '2026-12-17'), 'custom');
});

// Owner money rule (af73099f): whole amounts stay whole, any other amount shows two decimals.
test('report amounts keep two decimals when they have cents', () => {
  assert.equal(formatMoneyCents(8550, true), '$85.50');
  assert.equal(formatMoneyCents(6500, true), '$65');
  assert.equal(formatMoneyCents(-1050, true), '−$10.50');
  assert.equal(formatMoneyCents(1050, true, { signed: true }), '+$10.50');
  assert.equal(formatMoneyCents(8550, false), '\u2066$85.50\u2069');
  assert.equal(formatMoney('85.5', true), '$85.50');
});

test('report days and times use the store time zone and the 12-hour clock', () => {
  const lastMinute = '2026-12-22T20:59:00Z';
  assert.equal(formatTime(lastMinute, false), '11:59 م');
  assert.equal(formatTime(lastMinute, true), '11:59 PM');
  assert.equal(formatTime('2026-12-21T21:05:00Z', true), '12:05 AM');
  assert.equal(formatTime(lastMinute, true, 'UTC'), '08:59 PM');
  assert.equal(formatDateTime(lastMinute, false), '22 كانون الأول · 11:59 م');
  assert.equal(formatDateTime(lastMinute, true), '22 Dec · 11:59 PM');
  assert.equal(formatShortDay('2026-12-22', true), '22 Dec');
  assert.equal(formatDay('2026-12-22', false), 'الثلاثاء، 22 كانون الأول');
  assert.equal(formatDateTime(null, true), '—');
});

test('treasury report times keep their shape, and their parts keep 24 hours', () => {
  const at = '2026-11-17T21:30:00Z';
  assert.equal(formatTreasuryTimestamp(at, 'Asia/Damascus'), '18/11/2026 · 12:30 ص');
  assert.equal(formatTreasuryTimestamp(at, 'Asia/Damascus', { english: true }), '18/11/2026 · 12:30 AM');
  assert.equal(formatTreasuryTimestamp(at, 'Asia/Damascus', { timeOnly: true, english: true }), '12:30 AM');
  assert.equal(formatTreasuryTimestamp(at, undefined), '—');
  assert.equal(siteTimestampParts(at, 'Asia/Damascus').hour, '00');
  assert.equal(siteTimestampParts(at, undefined), null);
});
