import assert from 'node:assert/strict';
import test from 'node:test';
import { adminLocationRows, impactRows, onlineLocationRows } from './productImpact.mjs';

const locations = [
  { id: 1, name: 'Warehouse', system_key: 'central-warehouse' },
  { id: 2, name: 'Online', system_key: 'online-store' },
  { id: 4, name: 'Bab Touma', system_key: null },
  { id: 3, name: 'Midan', system_key: null },
];

test('admin rows list branches, online, then warehouse, with zero for missing balances', () => {
  const rows = adminLocationRows({ locations, balances: [{ product_id: 9, store_id: 1, quantity: 40 }, { product_id: 8, store_id: 3, quantity: 99 }, { product_id: 9, store_id: 4, quantity: 2 }] }, 9);
  assert.deepEqual(rows.map((row) => [row.id, row.kind, row.quantity]), [[3, 'branch', 0], [4, 'branch', 2], [2, 'online', 0], [1, 'warehouse', 40]]);
});

test('admin rows say which locations hold a stock row, even at 0 (ADR 0043)', () => {
  const rows = adminLocationRows({ locations, balances: [{ product_id: 9, store_id: 3, quantity: 0 }, { product_id: 9, store_id: 1, quantity: 4 }] }, 9);
  assert.deepEqual(rows.map((row) => [row.id, row.quantity, row.stocked]), [[3, 0, true], [4, 0, false], [2, 0, false], [1, 4, true]]);
});

test('only the requesting store changes', () => {
  const rows = impactRows(onlineLocationRows({ locations: [{ store_id: 3, name: 'Midan', kind: 'branch', quantity: 1 }, { store_id: 2, name: 'Online', kind: 'online', quantity: 5 }] }), 2, 4);
  assert.deepEqual(rows.map((row) => [row.id, row.before, row.after]), [[3, 1, 1], [2, 5, 9]]);
});
