import assert from 'node:assert/strict';
import test from 'node:test';
import { isMine, rightsOf, transferFilters, transferList, transferParts } from './transferModel.mjs';

const warehouse = { id: 1, name: 'المستودع المركزي', system_key: 'central-warehouse' };
const downtown = { id: 3, name: 'Downtown' };
const coast = { id: 4, name: 'Coast' };
let id = 0;
const transfer = (status, from, to, more = {}) => ({
  id: ++id, reference: `TR-${id}`, product_id: 7, product_name: 'Tray', from, to, status, quantity: 6, received_quantity: 0, found_reported_quantity: 0,
  found_resolved_quantity: 0, lost_quantity: 0, outstanding_quantity: 6, receivable_quantity: 6, created_by_admin: false, events: [{ type: 'created', at: `2026-12-${10 + id}T10:00:00Z` }], ...more,
});
const allowed = (item, viewer) => Object.entries(rightsOf(item, viewer)).filter(([, value]) => value === true).map(([key]) => key);
const admin = { admin: true };
const at = (place) => ({ placeId: place.id });

test('the sender sends, the receiver counts, and nobody acts for a place that is not theirs', () => {
  const planned = transfer('awaiting_sender', downtown, coast);
  assert.deepEqual(allowed(planned, at(downtown)), ['ship', 'cancel']);
  assert.deepEqual(allowed(planned, at(coast)), []);
  assert.deepEqual(allowed(planned, admin), ['cancel'], 'a branch sends its own pieces');
  assert.deepEqual(allowed(transfer('awaiting_sender', warehouse, coast), admin), ['ship', 'cancel']);
  assert.deepEqual(allowed(transfer('awaiting_sender', downtown, coast, { created_by_admin: true }), at(downtown)), ['ship']);
  const moving = transfer('in_transit', downtown, coast);
  assert.deepEqual(allowed(moving, at(coast)), ['receive']);
  assert.deepEqual(allowed(moving, at(downtown)), []);
  assert.equal(isMine(planned, admin), false, 'being able to cancel is not a turn');
});

test('a shortage is looked for by its sender and closed by the admin', () => {
  const short = transfer('shortage', downtown, coast, { received_quantity: 4, outstanding_quantity: 2, receivable_quantity: 2 });
  assert.deepEqual(allowed(short, at(downtown)), ['reportFound']);
  assert.deepEqual(allowed(short, admin), ['resolveLost']);
  assert.deepEqual(allowed(short, at(coast)), ['receive'], 'what turns up can still be counted in');
  assert.deepEqual([at(downtown), at(coast), admin].map((viewer) => isMine(short, viewer)), [true, false, false], 'only the sender can look for it');
  const found = { ...short, found_reported_quantity: 1, receivable_quantity: 1 };
  assert.deepEqual(allowed(found, admin), ['resolveFound', 'resolveLost']);
  assert.equal(isMine(found, admin), true, 'what was found waits for its approval');
  assert.deepEqual([rightsOf(found, admin).reported, rightsOf(found, admin).missing], [1, 1]);
  const all = { ...short, found_reported_quantity: 2, receivable_quantity: 0 };
  assert.deepEqual(allowed(all, at(downtown)), [], 'nothing is left to look for');
  assert.deepEqual(allowed(all, admin), ['resolveFound']);
});

test('pieces that never left their place are looked for and closed like any shortage, and nobody receives them', () => {
  const missing = transfer('shortage', downtown, coast, { never_left: true });
  assert.deepEqual([at(downtown), at(coast), admin].map((viewer) => allowed(missing, viewer)), [['reportFound'], [], ['resolveLost']]);
  assert.deepEqual([at(downtown), at(coast), admin].map((viewer) => isMine(missing, viewer)), [true, false, false]);
  const found = { ...missing, found_reported_quantity: 6, receivable_quantity: 0 };
  assert.deepEqual([at(downtown), at(coast), admin].map((viewer) => allowed(found, viewer)), [[], [], ['resolveFound']]);
});

test('what waits for the reader stands first and the oldest of it on top, and what is finished follows as the server ordered it', () => {
  id = 0;
  const open = [
    transfer('awaiting_sender', coast, downtown), transfer('in_transit', downtown, coast),
    transfer('shortage', coast, warehouse, { receivable_quantity: 0, found_reported_quantity: 6 }), transfer('in_transit', coast, downtown), transfer('in_transit', warehouse, downtown),
  ];
  // One page of forty: the server searched it, so a word that it found by other rules is not taken away again.
  const finished = { rows: [transfer('cancelled', downtown, coast), transfer('received', downtown, coast)], count: 40 };
  const order = (viewer, filters = {}) => transferList(open, finished, viewer, filters).listed.map((row) => row.id);
  assert.deepEqual(order(at(downtown)), [4, 5, 3, 2, 1, 6, 7]);
  assert.deepEqual(order(at(downtown), { status: 'mine' }), [4, 5]);
  assert.deepEqual(order(admin, { status: 'shortage' }), [3]);
  assert.deepEqual(order(admin, { status: 'done' }), [6, 7]);
  assert.deepEqual(order(admin, { q: 'da-007 coast tr-2' }), [2, 6, 7]);
  assert.deepEqual(transferList(open, finished, at(downtown), {}).counts, { all: 45, mine: 2, moving: 4, shortage: 1, done: 40 });
  assert.deepEqual(transferFilters({ status: 'low', q: 'x' }), { q: 'x', status: 'all' }, 'the status of another tab is no filter here');
});

test('a transfer that follows up the missing pieces of an order is found by the number of that order', () => {
  const follow = transfer('shortage', downtown, coast, { order_number: 'DA-1042' });
  const list = transferList([follow, transfer('shortage', downtown, coast)], { rows: [] }, admin, { q: '1042' });
  assert.deepEqual(list.listed.map(({ id: found }) => found), [follow.id]);
});

test('what became of the pieces is said only where some are missing, found or lost', () => {
  assert.deepEqual(transferParts(transfer('in_transit', downtown, coast)), []);
  assert.deepEqual(transferParts(transfer('received', downtown, coast, { received_quantity: 6, outstanding_quantity: 0 })), []);
  assert.deepEqual(transferParts(transfer('shortage', downtown, coast, { received_quantity: 3, outstanding_quantity: 3, receivable_quantity: 2, found_reported_quantity: 1 })), [['received', 3], ['missing', 2], ['found', 1]]);
  assert.deepEqual(transferParts(transfer('resolved', downtown, coast, { received_quantity: 5, outstanding_quantity: 0, lost_quantity: 1 })), [['received', 5], ['lost', 1]]);
});
