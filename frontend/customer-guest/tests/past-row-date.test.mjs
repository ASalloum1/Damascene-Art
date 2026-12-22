import test from 'node:test';
import assert from 'node:assert/strict';
import { pastRowDate } from '../src/pages/customerAccount/orders/pastRowDate.mjs';

// #297 story 3, owner pick B (2026-12-19): a delivered row shows its delivery date, labelled as such.
const delivered = { status: 'completed', placed_at: '2026-12-10T09:00:00Z', delivered_at: '2026-12-14T12:00:00Z' };

test('a delivered order shows its delivery date as the delivery date', () => {
  assert.deepEqual(pastRowDate(delivered), { kind: 'delivered', date: '2026-12-14T12:00:00Z' });
});

test('rows without a saved delivery date keep the placed date, labelled as the order date', () => {
  // A legacy delivery has no saved date (#253 migration rule) and a refused order was never delivered.
  assert.deepEqual(pastRowDate({ ...delivered, delivered_at: null }), { kind: 'placed', date: '2026-12-10T09:00:00Z' });
  assert.deepEqual(pastRowDate({ ...delivered, status: 'refused' }), { kind: 'placed', date: '2026-12-10T09:00:00Z' });
  assert.deepEqual(pastRowDate({ status: 'cancelled', created_at: '2026-12-01T00:00:00Z' }), { kind: 'placed', date: '2026-12-01T00:00:00Z' });
});
