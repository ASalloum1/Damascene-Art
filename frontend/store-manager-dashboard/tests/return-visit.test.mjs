import assert from 'node:assert/strict';
import test from 'node:test';
import { isDecided, refundPreview, visitItem } from '../src/pages/returnVisit.js';

test('inspection and saved visit items keep the same refund and links on edits', () => {
  const saved = {
    product_cart_id: 3, unit_ordinal: 2, decision: 'accepted_sellable',
    reason: 'arrival_damage', note: null, refund_amount: 0,
    fulfills_visit_item_id: 4, return_request_item_id: 6,
  };
  assert.deepEqual(visitItem({ ...saved, id: 8, snapshot: {} }), saved);
  assert.deepEqual(visitItem({ ...saved, amount: '12.35', note: ' Check ' }), {
    ...saved, refund_amount: '12.35', note: 'Check',
  });
  const rejected = visitItem({ ...saved, decision: 'rejected' });
  assert.equal(rejected.refund_amount, undefined);
  assert.equal(rejected.fulfills_visit_item_id, undefined);
  assert.equal(rejected.return_request_item_id, 6);
});

test('a local reason selection previews server-priced shipping without modifying mixed saved reasons', () => {
  const draft = {
    status: 'draft',
    shipping_due_amount: 0,
    shipping_refund_by_reason: { store_error: 30.25, arrival_damage: 30.25 },
    items: [
      { decision: 'accepted_sellable', reason: 'customer_preference', refund_amount: 12.35 },
      { decision: 'accepted_damaged', reason: 'arrival_damage', refundable_amount: 85.50 },
      { decision: 'promised', reason: 'other' },
      { decision: 'rejected', reason: 'customer_damage' },
    ],
  };
  const local = refundPreview(draft, { reason: 'store_error' });
  assert.equal(local.reason, 'store_error');
  assert.equal(local.payout, 128.10);
  assert.equal(local.shipping, 30.25);
  assert.deepEqual(draft.items.map(item => item.reason), ['customer_preference', 'arrival_damage', 'other', 'customer_damage']);
  assert.equal(refundPreview(draft, {}).reason, '');
  assert.equal(refundPreview(draft, { note: 'Checked' }).payout, 97.85);

  const saved = {
    ...draft, shipping_due_amount: 30.25,
    items: draft.items.slice(0, 2).map(item => ({ ...item, reason: 'store_error' })),
  };
  assert.equal(refundPreview(saved, {}).payout, 128.10);
  assert.equal(refundPreview(saved, { reason: 'customer_preference' }).payout, 97.85);
  assert.equal(refundPreview({ ...draft, shipping_refund_by_reason: {} }, { reason: 'store_error' }).shipping, 0);
});

test('a rejected piece needs its condition, unless a draft kept only the rejection', () => {
  const entry = (value) => ({ value, unit: { share: '10.00' }, amount: '10.00' });
  assert.equal(isDecided(entry({ decision: 'rejected', choice: 'reject', condition: '' })), false);
  assert.equal(isDecided(entry({ decision: 'rejected', choice: 'reject', condition: 'good' })), true);
  assert.equal(isDecided(entry({ decision: 'rejected', choice: 'reject', condition: '', kept: true })), true);
  assert.equal(isDecided(entry({ decision: 'accepted_sellable', choice: 'accept', condition: '', kept: true })), false);
});
