import assert from 'node:assert/strict';
import test from 'node:test';
import { formatMoney, formatMoneyCents, presetOf } from './reports/reportFormat.js';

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
