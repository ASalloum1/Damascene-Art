import assert from 'node:assert/strict';
import test from 'node:test';
import { canBeGranted, grantProblem } from './warehouseGrant.mjs';

const product = { warehouse_quantity: 6, available_quantity: 4, consumed_quantity: 3 };

test('the offered quantity is a whole number from 0 to the available warehouse stock', () => {
  assert.deepEqual(['0', '4', 2].map((value) => grantProblem(value, product)), [null, null, null]);
  assert.deepEqual(['', '-1', '1.5', 'x'].map((value) => grantProblem(value, product)), ['whole', 'whole', 'whole', 'whole']);
  assert.equal(grantProblem('5', product), 'stock');
});

test('only products with warehouse stock or an unsold grant are offered for granting', () => {
  const rows = [[2, 0], [0, 3], [2, 3], [0, 0]].map(([warehouse_quantity, remaining_quantity]) => ({ warehouse_quantity, remaining_quantity }));
  assert.deepEqual(rows.map(canBeGranted), [true, true, true, false]);
  assert.equal(canBeGranted(undefined), false);
});
