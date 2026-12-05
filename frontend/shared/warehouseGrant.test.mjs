import assert from 'node:assert/strict';
import test from 'node:test';
import { grantProblem } from './warehouseGrant.mjs';

const product = { warehouse_quantity: 4, consumed_quantity: 1 };

test('a grant is a whole number between the consumed units and physical warehouse stock', () => {
  assert.deepEqual(['1', '4', 2].map((value) => grantProblem(value, product)), [null, null, null]);
  assert.deepEqual(['', '-1', '1.5', 'x'].map((value) => grantProblem(value, product)), ['whole', 'whole', 'whole', 'whole']);
  assert.equal(grantProblem('5', product), 'stock');
  assert.equal(grantProblem('0', product), 'consumed');
});
