// Treasury amounts and dates read like every other staff page (#179).
import assert from 'node:assert/strict';
import test from 'node:test';
import { cents, decimal, formatDateTime, money, signedMoneyCents } from '../src/pages/admin/treasuryMoney.js';

test('treasury amounts group thousands and show cents only when there are some', () => {
  assert.equal(money('65.00', '$'), '$65');
  assert.equal(money(1234.5, '$'), '$1,234.50');
  assert.equal(money(-384251.79, '$'), '−$384,251.79');
  assert.equal(money(-10, '$'), '−$10');
  assert.equal(money(0, '$'), '$0');
  assert.equal(money('not a number', '$'), '$0');
});

test('an amount is rounded to the cent first, so zero never carries a minus sign', () => {
  assert.equal(money(-0.001, '$'), '$0');
  assert.equal(money(1.005, '$'), '$1');
  assert.equal(money(0.1 + 0.2, '$'), '$0.30');
});

test('differences keep their sign before the dollar', () => {
  assert.equal(signedMoneyCents(150000, '$'), '+$1,500');
  assert.equal(signedMoneyCents(-123450, '$'), '−$1,234.50');
  assert.equal(signedMoneyCents(0, '$'), '$0');
});

test('amounts sent to the server and put in fields keep two plain decimals', () => {
  assert.equal(decimal(cents('1234.5')), '1234.50');
  assert.equal(decimal(-38425179), '-384251.79');
});

test('the ledger date puts the day first in both languages, with the store clock', () => {
  assert.equal(formatDateTime('2026-12-21T21:05:00Z', false), '22/12/2026 · 12:05 ص');
  assert.equal(formatDateTime('2026-12-22T20:59:00Z', true), '22/12/2026 · 11:59 PM');
  assert.equal(formatDateTime(null, true), '—');
});
