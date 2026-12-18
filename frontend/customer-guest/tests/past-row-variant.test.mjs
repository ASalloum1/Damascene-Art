import test from 'node:test';
import assert from 'node:assert/strict';
import { pastRowDate, pastRowVariant } from '../src/pages/customerAccount/orders/pastRowVariant.mjs';

// #297 story 3: the owner compares the past-order row's dates at the design review.
const delivered = { status: 'completed', placed_at: '2026-12-10T09:00:00Z', delivered_at: '2026-12-14T12:00:00Z' };

test('the past-order variant comes from ?variant= and falls back to A', () => {
  assert.equal(pastRowVariant('?variant=B'), 'B');
  assert.equal(pastRowVariant('?variant=b&tab=orders'), 'B');
  assert.equal(pastRowVariant('?variant=Z'), 'A');
  assert.equal(pastRowVariant(''), 'A');
});

test('B shows a delivered order its delivery date; A and other orders keep the placed date', () => {
  assert.equal(pastRowDate(delivered, 'A'), '2026-12-10T09:00:00Z');
  assert.equal(pastRowDate(delivered, 'B'), '2026-12-14T12:00:00Z');
  // A legacy delivery has no saved date (#253 migration rule) and a refused order was never delivered.
  assert.equal(pastRowDate({ ...delivered, delivered_at: null }, 'B'), '2026-12-10T09:00:00Z');
  assert.equal(pastRowDate({ ...delivered, status: 'refused' }, 'B'), '2026-12-10T09:00:00Z');
  assert.equal(pastRowDate({ status: 'cancelled', created_at: '2026-12-01T00:00:00Z' }, 'B'), '2026-12-01T00:00:00Z');
});
