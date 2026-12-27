import assert from 'node:assert/strict';
import test from 'node:test';

import { fromLogApi } from './specialRequests/log/fromLogApi.js';
import { fromApi, laneRequests, matchesRequest } from './specialRequests/requestsModel.js';

const day = (number) => `2026-12-${String(number).padStart(2, '0')}T10:00:00+03:00`;
const request = (id, status, sent, more = {}) => fromApi({
  id, type: 'custom', status, created_at: day(sent), items: [], customer: { name: 'Rama Ali', email: 'rama@example.com', phone: '0944123456' }, ...more,
});
const ids = (list) => list.map(({ id }) => id);

test('«بانتظارنا» shows the new requests first, then who waits longest', () => {
  const requests = [request(1, 'in_progress', 9), request(2, 'new', 20), request(3, 'awaiting_quote', 3), request(4, 'new', 12)];
  assert.deepEqual(ids(laneRequests(requests, 'ours')), [4, 2, 3, 1]);
});

test('a new request that was opened here keeps its place among the new ones', () => {
  const requests = [request(1, 'in_progress', 9), request(2, 'in_progress', 20), request(3, 'new', 21)];
  assert.deepEqual(ids(laneRequests(requests, 'ours', new Set([2]))), [2, 3, 1]);
  assert.deepEqual(ids(laneRequests(requests, 'ours')), [3, 1, 2]);
});

test('the other columns count the wait from the price sent and from the acceptance', () => {
  const requests = [
    request(1, 'awaiting_customer', 1, { quote: { price: 90, at: day(20) } }),
    request(2, 'awaiting_customer', 15, { quote: { price: 80, at: day(16) } }),
    request(3, 'shipped', 1, { decision: { kind: 'accepted', price: 70, at: day(18) } }),
    request(4, 'processing', 9, { decision: { kind: 'accepted', price: 60, at: day(10) } }),
    request(5, 'completed', 2),
  ];
  assert.deepEqual(ids(laneRequests(requests, 'customer')), [2, 1]);
  assert.deepEqual(ids(laneRequests(requests, 'execution')), [4, 3]);
});

test('the search finds a request as people type: its number, a phone, a word without its marks', () => {
  const found = (typed, more) => matchesRequest(request(41, 'new', 1, more), typed);
  assert.ok(found('41'));
  assert.ok(found('#41'));
  assert.ok(found('944 123 456'));
  assert.ok(found('0999000111', { contact: { name: 'Rama Ali', phone: '+963 999 000 111' } }));
  assert.ok(found('ارابيسك', { notes: 'علبة أرابيسك' }));
  assert.ok(found('ali rama'));
  assert.ok(!found('42'));
});

test('a period of the log keeps the money apart from what ended without being made', () => {
  const row = (id, event, status, more) => ({ event, at: day(id), amount: null, request: { id, type: 'custom', status, items: [], ...more } });
  const accepted = { decision: { kind: 'accepted', price: 300 } };
  const log = fromLogApi({
    period: {}, periods: [], timezone: 'Asia/Damascus', pending: { amount: 500 },
    totals: { collected: 280, collected_count: 1, accepted: 2, rejected: 1, closed: 0, cancelled: 1 },
    rows: [
      { ...row(1, 'collected', 'completed', accepted), amount: 280 },
      { ...row(2, 'decided', 'processing', accepted), amount: 300 },
      row(3, 'decided', 'rejected', { decision: { kind: 'rejected', reason: 'خارج عملنا' } }),
      row(4, 'cancelled', 'cancelled', { ...accepted, cancellation: { reason: 'سافر العميل', at: day(4) } }),
    ],
  });
  assert.deepEqual(log.money.map(({ kind, amount }) => [kind, amount]), [['collected', 280], ['accepted', 300]]);
  assert.deepEqual(log.endings.map(({ kind, reason }) => [kind, reason]), [['rejected', 'خارج عملنا'], ['cancelled', 'سافر العميل']]);
  assert.deepEqual([log.collected, log.received, log.pending], [280, 1, 500]);
});
