import assert from 'node:assert/strict';
import test from 'node:test';
import { productSummary } from './productSummary.mjs';

test('only distinct names beyond the first contribute to the product suffix', () => {
  assert.equal(productSummary([], true), null);
  assert.equal(productSummary(['Box'], true), null);
  assert.equal(productSummary(['Box', 'Box'], true), null);
  assert.deepEqual(productSummary(['Mirror', 'Box', 'Mirror', 'Box'], true),
    { first: 'Mirror', count: '+1', label: 'more product' });
  assert.deepEqual(productSummary(['Box', 'Mirror', 'Tray'], true),
    { first: 'Box', count: '+2', label: 'more products' });
});

test('parcel condition lines count once per product and leave all details intact', () => {
  const names = Object.freeze(['Box', 'Box', 'Tray', 'Box']);
  assert.deepEqual(productSummary(names, false), { first: 'Box', count: '+1', label: 'منتج آخر' });
});

test('Arabic suffix agrees with the number of other products and uses Western digits', () => {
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
    assert.deepEqual(productSummary(['Mirror', ...names], false), { first: 'Mirror', count, label });
  }
});
