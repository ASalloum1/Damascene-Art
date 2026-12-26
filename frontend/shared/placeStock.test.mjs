import assert from 'node:assert/strict';
import test from 'node:test';
import { canBeSent, neediest, placeLevel, placeList, placeRows, transferStart } from './placeStock.mjs';

const locations = [
  { id: 1, name: 'المستودع المركزي', system_key: 'central-warehouse' }, { id: 2, name: 'المتجر الإلكتروني', system_key: 'online-store' },
  { id: 3, name: 'Downtown' }, { id: 4, name: 'Coast' },
];
const balance = (product_id, store_id, quantity, available_quantity = quantity) => ({ product_id, store_id, quantity, available_quantity });
const stock = {
  locations,
  products: [{ id: 1, total_quantity: 49 }, { id: 2, total_quantity: 21 }, { id: 3, total_quantity: 30 }],
  balances: [
    balance(1, 1, 30, 4), balance(1, 3, 12), balance(1, 4, 7), // enough everywhere
    balance(2, 1, 18), balance(2, 3, 0), balance(2, 4, 3), // out in one branch, low in the other
    balance(3, 1, 30),
  ],
};
const rows = placeRows([{ id: 1, name: 'Tray' }, { id: 2, name: 'Box' }, { id: 3, name: 'Vase' }, { id: 4, name: 'New' }], stock);
const all = { q: '', status: 'all', location: '' };
const ids = (filters) => placeList(rows, { ...all, ...filters }).listed.map((row) => row.id);

test('a product stands as its poorest place does, whatever the warehouse holds', () => {
  assert.equal(placeLevel(rows[1]), 'empty');
  assert.equal(placeLevel(rows[1], '4'), 'low');
  assert.equal(placeLevel(rows[2]), 'ok', 'a place that does not keep the product does not count');
  assert.equal(placeLevel(rows[3]), 'empty', 'nothing anywhere');
  assert.equal(rows[0].stock, 49, 'the total is the server’s');
});

test('what runs out first stands on top, and a place shows only what it keeps', () => {
  assert.deepEqual(ids({}), [4, 2, 1, 3]);
  assert.deepEqual(ids({ location: '4' }), [2, 1]);
  assert.deepEqual(ids({ status: 'empty', location: '4' }), []);
  assert.deepEqual(ids({ status: 'low' }), [2]);
  assert.deepEqual(ids({ q: 'da-001' }), [1]);
  assert.deepEqual(placeList(rows, all).counts, { all: 4, low: 1, empty: 2 });
});

test('a transfer starts at the place that can send the most and ends at the one with the fewest', () => {
  assert.deepEqual(transferStart(stock, 1), { sourceId: '3', destinationId: '4' }, 'reserved pieces cannot be sent');
  assert.deepEqual(transferStart(stock, 2), { sourceId: '1', destinationId: '3' });
  assert.deepEqual(transferStart(stock, 2, 4), { sourceId: '1', destinationId: '4' });
  assert.deepEqual(transferStart(stock, 2, 1), { sourceId: '4', destinationId: '1' }, 'never from the place it goes to');
  assert.deepEqual(transferStart(stock, 3), { sourceId: '1', destinationId: '2' });
  assert.deepEqual(transferStart(stock), { sourceId: '1', destinationId: '2' });
  assert.deepEqual(transferStart({}), { sourceId: '', destinationId: '' });
});

test('a row offers a transfer only when another place has pieces', () => {
  assert.equal(neediest(rows[1]), 3);
  assert.equal(neediest(rows[1], '4'), 4);
  assert.equal(neediest(rows[2]), null, 'one place keeps it, so the person says where to');
  assert.equal(canBeSent(rows[1], 3), true);
  assert.equal(canBeSent(rows[2], 1), false);
  assert.equal(canBeSent(rows[3], null), false);
});
