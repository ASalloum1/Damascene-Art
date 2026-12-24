import assert from 'node:assert/strict';
import test from 'node:test';
import { isMoneyAmount, moneyAmountMessage } from './moneyAmount.mjs';

test('an amount is plain digits with up to two decimals', () => {
  for (const good of ['1', '0.01', '.5', '12.5', '12.50', ' 40 ', '٤٠٫٥']) assert.equal(isMoneyAmount(good), true, good);
  for (const bad of ['', '   ', undefined, null, '-5', '1.234', '1e3', 'abc', '1,000', '5.', '.']) assert.equal(isMoneyAmount(bad), false, String(bad));
});

test('zero counts only where it is allowed', () => {
  assert.equal(isMoneyAmount('0'), false);
  assert.equal(isMoneyAmount('0.00'), false);
  assert.equal(isMoneyAmount('0', { zero: true }), true);
});

test('the largest amount is inside the limit, one cent more is not', () => {
  assert.equal(isMoneyAmount('128.40', { max: '128.40' }), true);
  assert.equal(isMoneyAmount('128.41', { max: '128.40' }), false);
  assert.equal(isMoneyAmount('0.3', { max: 0.1 + 0.2 }), true);
});

test('the message names the limits in the page language', () => {
  assert.equal(moneyAmountMessage(false, { max: '128.4' }), 'أدخل مبلغاً موجباً لا يتجاوز $128.40، بمنزلتين عشريتين كحد أقصى.');
  assert.equal(moneyAmountMessage(true, { zero: true, max: 40 }), 'Enter 0 to $40 with up to two decimal places.');
});
