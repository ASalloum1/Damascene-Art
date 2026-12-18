import assert from 'node:assert/strict';
import test from 'node:test';
import { deriveSales } from './reports/salesModel.js';
import { treasuryMovementLabel, treasurySourceLabel } from './treasuryMovementLabels.mjs';

test('branch refunds keep POS deductions separate from online receivables on a mixed day', () => {
  const date = '2026-12-10';
  const model = deriveSales({
    period: { from: date, to: date, timezone: 'Asia/Damascus' },
    sales_by_channel: {
      online: { sales_amount: null, refunds_amount: '9.00', net_amount: null },
      in_store: { sales_amount: '10.00', refunds_amount: '3.34', net_amount: '6.66' },
    },
    returns: [
      { id: 1, channel: 'online', business_date: date, order_number: 'ORD-1', amount: '9.00' },
      { id: 1, channel: 'in_store', business_date: date, reference: 'POS-000007', amount: '3.34' },
    ],
  });
  assert.equal(model.netCents, 666);
  assert.equal(model.refundCents, 1234);
  assert.equal(model.days[0].deducted, 334);
  assert.equal(model.days[0].owed, 900);
  assert.deepEqual(model.refunds.map(row => row.reference), ['ORD-1', 'POS-000007']);
  assert.equal(treasuryMovementLabel('pos_return_refund', 'en'), 'In-store sale refund');
  assert.equal(treasurySourceLabel('in_store_sale_return', 'ar'), 'إرجاع بيع الفرع');
});
