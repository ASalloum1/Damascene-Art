import test from 'node:test';
import assert from 'node:assert/strict';
import { changeDue, lineSubtotal, saleTotals, typedAmount } from '../src/utils/posTotals.mjs';

const line = (price, quantity, unitPrice = '') => ({ product: { price }, quantity, unitPrice });

test('a typed amount is a number, and a wrong or empty one is none', () => {
  assert.equal(typedAmount(''), null);
  assert.equal(typedAmount('80'), 80);
  assert.equal(typedAmount('0'), 0);
  assert.equal(typedAmount('8o'), null);
  assert.equal(lineSubtotal(line('82.50', 3)), 247.5);
  assert.equal(lineSubtotal(line('95', 2, '80')), 160);
  assert.equal(lineSubtotal(line('95', 2, '8o')), 190);
});

test('the total is the sum, unless another total was agreed, and the discount is measured from the catalog', () => {
  assert.deepEqual(saleTotals([line('95', 2), line('82.50', 1)]), { subtotal: 272.5, total: 272.5, catalogTotal: 272.5, discountPercent: null });
  assert.deepEqual(saleTotals([line('95', 2, '80')], null, '150'), { subtotal: 160, total: 150, catalogTotal: 190, discountPercent: '21.05%' });
  assert.deepEqual(saleTotals([line('95', 2)], null, 'abc'), { subtotal: 190, total: 190, catalogTotal: 190, discountPercent: null });
});

test('a coupon takes its share in cents and never goes below zero, and an agreed total does not join it', () => {
  assert.deepEqual(saleTotals([line('82.50', 1)], { type: 'percentage', value: 15 }, '10'), { subtotal: 82.5, total: 70.13, catalogTotal: 82.5, discountPercent: '14.99%' });
  assert.equal(saleTotals([line('332', 1)], { type: 'percentage', value: 20 }).discountPercent, '20%');
  assert.deepEqual(saleTotals([line('42', 1)], { type: 'fixed_amount', value: 50 }), { subtotal: 42, total: 0, catalogTotal: 42, discountPercent: '100%' });
});

test('the change is counted in cents, below zero while money is missing, and is nothing before an amount is typed', () => {
  assert.equal(changeDue('100', 82.3), 17.7);
  assert.equal(changeDue('80', 82.5), -2.5);
  assert.equal(changeDue('0', 0), 0);
  assert.equal(changeDue(' ', 82.5), null);
  assert.equal(changeDue('1,00', 82.5), null);
});
