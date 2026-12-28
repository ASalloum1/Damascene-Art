import assert from 'node:assert/strict';
import test from 'node:test';
import { stockMark, waitedFor } from './stockLevel.mjs';

const balances = [
  { store_id: 3, product_id: 1, quantity: 0, awaited_quantity: 2 },
  { store_id: 4, product_id: 1, quantity: 0, awaited_quantity: 0 },
];
const requested = new Map([
  [2, [{ storeId: 3, state: 'pending' }, { storeId: 4, state: 'moving' }]],
  [3, [{ storeId: 3, state: 'review' }, { storeId: 4, state: 'awaiting_purchase' }]],
]);

test('an order waits only at the place that misses its pieces', () => {
  const waited = waitedFor(balances, requested);
  assert.equal(waited(1, 3), true);
  assert.equal(waited(1, 4), false);
});

test('a request waits at the place that asked, until its pieces move', () => {
  const waited = waitedFor(balances, requested);
  assert.equal(waited(2, 3), true);
  assert.equal(waited(2, 4), false, 'the transfer is already under way');
  assert.equal(waited(3, 3), false, 'added pieces wait for a review, not for a transfer');
  assert.equal(waited(3, 4), true);
});

test('before the stock and the requests are there, nobody waits', () => {
  assert.equal(waitedFor(undefined, null)(1, 3), false);
});

test('only an empty place is marked as waited for', () => {
  assert.equal(stockMark(0, true), 'waited');
  assert.equal(stockMark(0, false), 'empty');
  assert.equal(stockMark(3, true), 'low');
  assert.equal(stockMark(9, true), 'ok');
});
