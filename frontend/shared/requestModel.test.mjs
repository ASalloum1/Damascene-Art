import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesRequest, needsDecision, openedRequest, requestChanges, requestFilters, requestList, requestPage, requestProgress } from './requestModel.mjs';

const line = (id, name, status, rest = {}) => ({ id, status, quantity: 6, remaining_quantity: 6, product: { id, name }, ...rest });
const refill = (id, at, lines) => ({ id: `restock-${id}`, number: `RR-00000${id}`, type: 'restock', status: 'mixed', created_at: at, store: { id: 1, name: 'Coast' }, lines });
const change = (proposal, rest = {}) => ({
  id: 5, number: 'PR-000005', type: 'modification', status: 'pending', created_at: '2026-12-20', store: { id: 2, name: 'Downtown' },
  product: { id: 9, name: 'مرآة', price: 95, details: null, category: { id: 3, name: 'ديكور' } }, proposal, ...rest,
});

test('a request with several products shows the one that needs somebody most, and how many are done', () => {
  const lines = [line(1, 'أ', 'closed'), line(2, 'ب', 'awaiting_purchase'), line(3, 'ج', 'pending')];
  assert.deepEqual(requestProgress(refill(1, '', lines)), { state: 'pending', done: 1, total: 3 });
  assert.deepEqual(requestProgress(refill(1, '', lines.slice(0, 2))), { state: 'awaiting_purchase', done: 1, total: 2 });
  assert.deepEqual(requestProgress(change({})), { state: 'pending', done: 0, total: 1 });
});

test('what was sent in full waits for its count and for no decision', () => {
  const sent = refill(1, '', [line(1, 'أ', 'partially_fulfilled', { remaining_quantity: 0 })]);
  assert.equal(requestProgress(sent).state, 'moving');
  assert.equal(needsDecision(sent), false);
  assert.equal(needsDecision(refill(1, '', [line(1, 'أ', 'partially_fulfilled', { remaining_quantity: 2 })])), true);
  // Without a quantity only a person can say that it is enough.
  assert.equal(needsDecision(refill(1, '', [line(1, 'أ', 'partially_fulfilled', { quantity: null, remaining_quantity: null })])), true);
  assert.equal(needsDecision(change({}, { status: 'approved' })), false);
});

test('a change request names only the fields that differ from the card', () => {
  assert.deepEqual(requestChanges(change({ name: 'مرآة ', price: '95.00', details: '', category_id: 3 }, { proposed_category: { id: 3 } })), []);
  assert.deepEqual(requestChanges(change({ name: 'مرآة', price: 110, details: 'خشب' })), [
    { field: 'price', from: 95, to: 110 },
    { field: 'details', from: null, to: 'خشب' },
  ]);
  assert.deepEqual(requestChanges(change({ category_id: 4 }, { proposed_category: { id: 4, name: 'هدايا' } })), [
    { field: 'category', from: { id: 3, name: 'ديكور' }, to: { id: 4, name: 'هدايا' } },
  ]);
  // Not asked for: the branch left the category alone.
  assert.deepEqual(requestChanges(change({ price: 95 }, { proposed_category: null })), []);
  assert.deepEqual(requestChanges(change({ price: 110 }, { status: 'approved' })), []);
});

test('photos of a change request are counted as added and removed', () => {
  const entries = [{ product_image_id: 1 }, { product_image_id: 2, removed: true }, { draft_image_id: 'x' }, { draft_image_id: 'y' }, { draft_image_id: 'z', removed: true }];
  assert.deepEqual(requestChanges(change({ gallery: { entries } })), [{ field: 'photos', added: 2, removed: 1 }]);
});

test('open requests come newest first, oldest first when asked, and the counts say every type', () => {
  const requests = [
    refill(1, '2026-12-21', [line(1, 'صينية', 'pending')]),
    refill(2, '2026-12-23', [line(1, 'صينية', 'closed')]),
    change({}),
    refill(3, '2026-12-22', [line(2, 'علبة', 'pending'), line(1, 'صينية', 'pending')]),
  ];
  const ids = (query) => requestList(requests, requestFilters(query)).rows.map((row) => row.key);
  assert.deepEqual(ids({}), ['restock-3', 'restock-1', '5']);
  assert.deepEqual(ids({ sort: 'oldest' }), ['5', 'restock-1', 'restock-3']);
  assert.deepEqual(ids({ status: 'all', type: 'restock' }), ['restock-2', 'restock-3', 'restock-1']);
  assert.deepEqual(requestList(requests, requestFilters({ type: 'restock' })).counts, { all: 3, restock: 2, addition: 0, modification: 1 });
  // The online manager's review has no refills, and an unknown word in the address is no filter.
  assert.deepEqual(requestFilters({ type: 'restock', sort: 'x', status: 'late' }, ['addition', 'modification']), { q: '', type: 'all', status: 'open', sort: 'newest' });
});

test('by name, every product that is asked for has a row beside the others of its name', () => {
  const requests = [
    refill(1, '2026-12-21', [line(1, 'صينية', 'pending')]),
    refill(3, '2026-12-22', [line(2, 'علبة', 'pending'), line(1, 'صينية', 'pending')]),
  ];
  const { rows, items } = requestList(requests, requestFilters({ sort: 'name' }));
  assert.deepEqual(rows.map((row) => row.key), ['restock-3:1', 'restock-1:1', 'restock-3:2']);
  assert.deepEqual(items.map((item) => item.id), ['restock-3', 'restock-1']);
  assert.deepEqual(requestList(requests, requestFilters({ sort: 'name', q: 'علبة' })).rows.map((row) => row.key), ['restock-3:2']);
});

test('the search finds a number, a product of a line, a code with or without QR, and a place', () => {
  const asked = refill(7, '', [line(22, 'شنتة خشب', 'pending')]);
  for (const typed of ['RR-000007', 'شنته', 'DA-022', 'qr-da-022', 'coast', '']) assert.equal(matchesRequest(asked, typed), true, typed);
  assert.equal(matchesRequest(asked, 'صينية'), false);
});

test('the address opens a request by the link of the bell and by the link of a home', () => {
  const asked = refill(7, '', []);
  assert.equal(openedRequest([asked, change({})], { request: 'restock-7' }), asked);
  assert.equal(openedRequest([asked, change({})], { requestId: 5 }).id, 5);
  assert.equal(openedRequest([asked], { requestId: '7' }), null);
  assert.equal(openedRequest([asked], {}), null);
});

test('a page of the server keeps the order of its rows, also when one request stands in several', () => {
  const refill = { id: 'restock-12', type: 'restock', lines: [{ id: 5 }, { id: 6 }] };
  const card = { id: 34, type: 'addition' };
  const counts = { all: 90, restock: 80, addition: 9, modification: 1 };
  const answer = {
    requests: [refill, card],
    page: { counts, rows: [{ request_id: 'restock-12', line_id: 6 }, { request_id: 34, line_id: null }, { request_id: 'restock-12', line_id: 5 }] },
  };
  const list = requestPage(answer);
  assert.deepEqual(list.rows, [
    { key: 'restock-12:6', item: refill, line: { id: 6 } },
    { key: '34', item: card, line: null },
    { key: 'restock-12:5', item: refill, line: { id: 5 } },
  ]);
  assert.deepEqual(list.items, [refill, card]);
  assert.deepEqual(list.counts, counts);
  assert.deepEqual(requestPage(null), { rows: [], items: [], counts: {} });
});
