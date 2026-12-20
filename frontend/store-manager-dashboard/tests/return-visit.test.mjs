import assert from 'node:assert/strict';
import test from 'node:test';
import { refundPreview } from '../src/pages/returnVisit.js';

test('a local reason selection leaves mixed reasons intact and withholds payout until a saved preview', () => {
  const draft = {
    status: 'draft',
    shipping_due_amount: 0,
    items: [
      { decision: 'accepted_sellable', reason: 'customer_preference', refund_amount: 12.35 },
      { decision: 'accepted_damaged', reason: 'arrival_damage', refundable_amount: 85.50 },
      { decision: 'promised', reason: 'other' },
      { decision: 'rejected', reason: 'customer_damage' },
    ],
  };
  const local = refundPreview(draft, { reason: 'store_error' });
  assert.equal(local.reason, 'store_error');
  assert.equal(local.payout, null);
  assert.equal(local.shipping, null);
  assert.deepEqual(draft.items.map(item => item.reason), ['customer_preference', 'arrival_damage', 'other', 'customer_damage']);
  assert.equal(refundPreview(draft, {}).reason, '');
  assert.equal(refundPreview(draft, { note: 'Checked' }).payout, 97.85);

  const saved = {
    ...draft, shipping_due_amount: 30.25,
    items: draft.items.slice(0, 2).map(item => ({ ...item, reason: 'store_error' })),
  };
  assert.equal(refundPreview(saved, {}).payout, 128.10);
  assert.equal(refundPreview(saved, { reason: 'customer_preference' }).payout, null);
});
