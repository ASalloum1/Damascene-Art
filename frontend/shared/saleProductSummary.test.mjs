import assert from 'node:assert/strict';
import test from 'node:test';
import { saleProductSummary } from './saleProductSummary.mjs';

test('only distinct names beyond the first contribute to the sale suffix', () => {
  assert.equal(saleProductSummary([], true), null);
  assert.equal(saleProductSummary(['Box', 'Box'], true), null);
  assert.deepEqual(saleProductSummary(['Mirror', 'Box', 'Mirror', 'Box'], true),
    { first: 'Mirror', count: '+1', label: 'more product' });
  assert.deepEqual(saleProductSummary(['Box', 'Mirror', 'Tray'], true),
    { first: 'Box', count: '+2', label: 'more products' });
});

test('Arabic sale suffix agrees with the number of other products and uses Western digits', () => {
  for (const [others, count, label] of [
    [1, '+1', 'منتج آخر'],
    [2, '+2', 'منتجان آخران'],
    [3, '+3', 'منتجات أخرى'],
    [10, '+10', 'منتجات أخرى'],
    [11, '+11', 'منتجاً آخر'],
    [99, '+99', 'منتجاً آخر'],
    [100, '+100', 'منتج آخر'],
    [1000, '+1,000', 'منتج آخر'],
  ]) {
    const names = Array.from({ length: others }, (_, index) => `Box ${index}`);
    assert.deepEqual(saleProductSummary(['Mirror', ...names], false), { first: 'Mirror', count, label });
  }
});
