import assert from 'node:assert/strict';
import test from 'node:test';
import { branchRows, daysOff } from './branchRows.mjs';

const stores = [
  { id: 5, name: 'New', status: 'active' }, { id: 4, name: 'Coast', status: 'active' },
  { id: 6, name: 'Closed', status: 'disabled' }, { id: 3, name: 'Downtown', status: 'active' },
];
const month = (id, net, count = 1) => ({ store: { id }, net_amount: net, sales_count: count, refunds_amount: '0.00' });

test('each branch stands beside its own month, day and online switch', () => {
  const [first] = branchRows({
    stores, sales: { sites: [month(2, '9000.00'), month(3, '200.00'), month(4, '10.00')] },
    sites: [{ site: { store_id: 3 }, till: 128000 }, { site: { store_id: 4 }, till: 500 }], sources: [{ store_id: 4, enabled: false }, { store_id: 3, enabled: true }],
  });
  assert.equal(first.store.name, 'Downtown');
  assert.equal(first.month.net_amount, '200.00');
  assert.equal(first.day.till, 128000);
  assert.equal(first.source.enabled, true);
});

test('the branches stand in the order of the report, and a disabled branch last whatever it sold', () => {
  const rows = branchRows({ stores, sales: { sites: [month(6, '5000.00'), month(4, '1000.00'), month(3, '90.00')] }, sites: [], sources: [] });
  assert.deepEqual(rows.map(({ store }) => store.name), ['Coast', 'Downtown', 'New', 'Closed']);
});

test('a branch that sold nothing is not the same as sales that did not load', () => {
  const sold = (sales) => branchRows({ stores: [stores[0]], sales, sites: null, sources: null })[0].sold;
  assert.equal(sold({ sites: [] }), false);
  assert.equal(sold({ sites: [month(5, '0.00', 0)] }), false);
  assert.equal(sold({ sites: [month(5, '10.00')] }), true);
  assert.equal(sold(null), null);
});

test('the days off follow the week', () => {
  assert.deepEqual(daysOff({ off: ['6', 0, 5] }), [0, 5, 6]);
  assert.deepEqual(daysOff(null), []);
});
