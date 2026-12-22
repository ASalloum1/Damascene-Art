import assert from 'node:assert/strict';
import test from 'node:test';
import { branchDueAmount, deriveReceivables } from './reports/receivablesModel.js';

// The settlements API's receivable_amount is paid out minus received, so it still holds payouts on their way.
const downtown = {
  id: 3,
  name: 'Damascene Art Downtown',
  accrued_amount: '407.00',
  received_amount: '160.00',
  receivable_amount: '247.00',
  in_transit_amount: '50.00',
  shortage_amount: '20.00',
  available_amount: '177.00',
};
const coast = {
  id: 4,
  name: 'Damascene Art Coast',
  accrued_amount: '132.00',
  received_amount: '40.00',
  receivable_amount: '92.00',
  in_transit_amount: '30.00',
  shortage_amount: '0.00',
  available_amount: '62.00',
};

test('a payout in transit leaves the amount still owed, and a shortfall under review stays in it', () => {
  assert.equal(branchDueAmount(downtown), 197);
  assert.equal(branchDueAmount(coast), 62);
  assert.equal(branchDueAmount({ receivable_amount: '10.00', in_transit_amount: '25.00' }), 0);
  assert.equal(branchDueAmount(null), 0);
});

test('the receivables model shows each branch and the total still owed without the money in transit', () => {
  const model = deriveReceivables({ branches: [downtown, coast], settlements: [] }, 'online');
  assert.deepEqual(model.branches.map((branch) => branch.due), [19700, 6200]);
  assert.equal(model.totals.due, 25900);
  assert.equal(model.totals.inTransit, 8000);
});

test('a branch sees its own summary the same way', () => {
  const { id, name, ...summary } = downtown;
  const model = deriveReceivables({ branch: { id, name }, summary, settlements: [] }, 'branch');
  assert.equal(model.branches[0].due, 19700);
});
