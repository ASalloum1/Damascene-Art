import assert from 'node:assert/strict';
import test from 'node:test';
import { kindTotals, rowsBySection, searchRows, sectionsOf, sectionTotals, totalsOf } from './dailyLog/logModel.mjs';

const at = (minute) => `2026-12-26T09:${String(minute).padStart(2, '0')}:00+00:00`;
const data = {
  timezone: 'Asia/Damascus',
  store: { id: 2, name: 'Downtown' },
  entries: [
    { id: 'pos_sale:1', type: 'pos_sale', store_id: 2, occurred_at: at(1), reference: 'POS-000001', amount: '50.10', lines: [{ name: 'Mirror', quantity: 1 }, { name: 'Box', quantity: 2 }] },
    { id: 'pos_return:1', type: 'pos_return', store_id: 2, occurred_at: at(9), reference: 'POS-RET-1', amount: '0.20', lines: [{ name: 'Box', quantity: 1 }] },
    { id: 'refused_parcel:1', type: 'refused_parcel', store_id: 2, occurred_at: at(5), reference: 'ORD-1', courier_paid: '4.00', lines: [{ name: 'Vase', quantity: 1, condition: 'intact' }, { name: 'Vase', quantity: 1, condition: 'missing' }] },
    { id: 'expense:1', type: 'expense', store_id: 2, occurred_at: at(2), reference: 'M-000001', category: 'supplies', description: 'Paper', amount: '10.30' },
  ],
  movements: [
    { id: 'pos-1', type: 'pos_sale', store_id: 2, occurred_at: at(1), quantity_delta: -1, reference: 'POS-000001', product_name: 'Mirror' },
    { id: 'transfer-out-1', type: 'transfer_out', store_id: 2, occurred_at: at(3), quantity_delta: -3, reference: 'T-1', product_name: 'Box', counterparty: { name: 'Coast' } },
  ],
  totals: { sales: { in: '50.10', out: '0.20', kinds: [{ type: 'pos_return', amount: '0.20' }, { type: 'pos_sale', amount: '50.10' }] }, expenses: { out: '10.30', kinds: [{ type: 'supplies', amount: '10.30' }] } },
};
const rows = rowsBySection(data, new Map(), true);

test('an entry stands once in its section, the newest first, and a sale is not repeated by its stock', () => {
  assert.deepEqual(rows.sales.map((row) => row.id), ['pos_return:1', 'refused_parcel:1', 'pos_sale:1']);
  assert.deepEqual([rows.expenses, rows.transfers, rows.requests, rows.intake].map((list) => list.length), [1, 1, 0, 0]);
  assert.equal(rows.transfers[0].quantity, 3);
  assert.equal(rows.transfers[0].otherSite, 'Coast');
});

test('money in, money out, and a refused parcel that is neither', () => {
  assert.deepEqual(rows.sales.map((row) => row.way), ['out', null, 'in']);
  assert.equal(rows.expenses[0].way, 'out');
  assert.equal(rows.sales[1].counted, false);
});

test('a whole section shows the server\'s sums, also when the entries say something else', () => {
  const other = { ...data.totals, sales: { ...data.totals.sales, in: '51.00' } };
  assert.deepEqual(sectionTotals('sales', rows.sales, other), [5100, 20]);
  assert.deepEqual(sectionTotals('expenses', rows.expenses, data.totals), [1030]);
  assert.deepEqual(sectionTotals('transfers', rows.transfers, data.totals), [0, 3]);
  assert.deepEqual(kindTotals('sales', rows.sales, data.totals), [['pos_sale', 5010], ['pos_return', 20]]);
  assert.deepEqual(kindTotals('transfers', rows.transfers, data.totals), [['transfer_out', 3]]);
});

test('the search reads names, numbers and kinds, and its sums are those of the rows it found', () => {
  assert.deepEqual(searchRows(rows.sales, ' box ').map((row) => row.id), ['pos_return:1', 'pos_sale:1']);
  assert.deepEqual(searchRows(rows.sales, 'refused').map((row) => row.id), ['refused_parcel:1']);
  assert.deepEqual(totalsOf('sales', searchRows(rows.sales, 'mirror')), [5010, 0]);
  assert.deepEqual(totalsOf('sales', searchRows(rows.sales, 'vase')), [0, 0]);
  assert.equal(searchRows(rows.sales, '  '), rows.sales);
});

test('the warehouse only moves stock, and requests show only for all places', () => {
  const stores = [{ id: 1, system_key: 'central-warehouse' }, { id: 2 }];
  assert.deepEqual(sectionsOf(stores, '1'), ['transfers', 'intake']);
  assert.deepEqual(sectionsOf(stores, '2'), ['sales', 'expenses', 'transfers', 'intake']);
  assert.equal(sectionsOf(stores, '').length, 5);
  assert.deepEqual(sectionsOf(null, ''), ['sales', 'expenses', 'transfers', 'intake']);
});
