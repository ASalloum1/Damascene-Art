import test from 'node:test';
import assert from 'node:assert/strict';
import { isInState, label, locationLabel, contact, merchandiseOrder, matchesDateFilter, matchesSearch, toIsoDay, selectedRecord } from './staff-orders/labels.js';

test('staff labels translate custody and named locations without replacing branch names', () => {
  const en = (_, english) => english;
  const ar = (arabic) => arabic;
  assert.equal(label(en, 'in_transit'), 'In transit');
  assert.equal(label(ar, 'shortage'), 'نقص قيد التحقق');
  assert.equal(label(en, 'refused'), 'Refused at delivery');
  assert.equal(label(ar, 'refused'), 'مرفوض عند الاستلام');
  assert.equal(label(en, 'unknown'), '—');
  assert.equal(locationLabel(en, 'المستودع المركزي'), 'Central Warehouse');
  assert.equal(locationLabel(ar, 'دمشق'), 'دمشق');
});

test('staff orders exclude shipping and use the charged wrapping fee and discounted merchandise', () => {
  const admin = merchandiseOrder({
    customer: 'ليلى', subtotal: 100, discount: 10, wrapping_fee: 7.5,
    amount: 110, items: [{ price: 100 }],
  });
  assert.equal(admin.total, 97.5);
  assert.equal(contact(admin).name, 'ليلى');

  const online = merchandiseOrder({
    customer: { name: 'Lina', phone: '123' }, item_total: 90, wrapping_fee: 0,
    total: 102.5, items: [{ line_total: 100 }],
  });
  assert.equal(online.amount, 90);
  assert.equal(online.discount, 10);
  assert.equal(contact(online).phone, '123');
});

test('a missing wrapping fee cannot silently turn into a fixed charge or free wrapping', () => {
  const order = merchandiseOrder({
    subtotal: 100, shipping: { wrapping_type: 'gift' }, items: [{ price: 100 }],
  });
  assert.equal(order.total, null);
});

test('the admin default is today, explicit all overrides it, and custom ranges include both ends', () => {
  const day = '2024-02-29';
  assert.equal(toIsoDay(day), day);
  assert.equal(matchesDateFilter(null, {}, 'today'), false);
  assert.equal(matchesDateFilter(day, { dateMode: 'all' }, 'today'), true);
  assert.equal(matchesDateFilter(day, { dateMode: 'month', dateMonth: '2024-02' }), true);
  const range = { dateMode: 'range', dateFrom: day, dateTo: '2024-03-01' };
  assert.equal(matchesDateFilter(day, range), true);
  assert.equal(matchesDateFilter('2024-03-01', range), true);
  assert.equal(matchesDateFilter('2024-03-02', range), false);
});

test('an order is found by its phone, typed with or without spaces and the country code, and by words without vowel marks', () => {
  const order = {
    order_number: 'ORD-20261226-0027', customer: 'رَامَة العلي', email: 'rama@example.com',
    shipping: { recipient_phone: '0999 000 004' }, items: [{ product_name: 'صُندوق موزاييك مُثمّن' }],
  };
  for (const typed of ['', '  ', '0027', 'رامه', 'صندوق موزاييك مثمن', 'RAMA@', '0999000004', '+963 999 000 004', '00963999000004', '0004', '\u0660\u0669\u0669\u0669']) {
    assert.equal(matchesSearch(order, typed), true, typed);
  }
  for (const typed of ['0999000005', '123', 'لينا']) assert.equal(matchesSearch(order, typed), false, typed);
  assert.equal(matchesSearch({ items: [] }, '0999'), false);
});

test('the state filter finds an order by its own state and by what its pieces wait for', () => {
  const order = (over, ...pieces) => ({ status: 'processing', items: [{ allocations: pieces.map((status) => ({ status })) }], ...over });
  const ready = order({ can_ship: true, can_cancel: true }, 'received');
  const coming = order({}, 'received', 'in_transit');
  const short = order({}, 'shortage');
  const task = { status: 'reserved' };
  const found = (state) => [ready, coming, short, task].map((row) => isInState(row, state));
  assert.deepEqual(found('ready'), [true, false, false, false]);
  assert.deepEqual(found('in_transit'), [false, true, false, false]);
  assert.deepEqual(found('shortage'), [false, false, true, false]);
  assert.deepEqual(found('processing'), [true, true, true, false]);
  assert.deepEqual(found('reserved'), [false, false, false, true]);
});

test('allocation links select the owning online order or the source task, even with string IDs', () => {
  const order = { id: 8, items: [{ allocations: [{ id: 42 }] }] };
  const task = { id: 42 };
  assert.equal(selectedRecord([order], { allocationId: '42' }, 'online'), order);
  assert.equal(selectedRecord([task], { allocationId: 42 }, 'task'), task);
  assert.equal(selectedRecord([order], { orderId: '8' }, 'admin'), order);
  assert.equal(selectedRecord([order], { open: 'first' }, 'online'), undefined);
  assert.equal(selectedRecord([order], { open: '9', allocationId: '42' }, 'online'), undefined);
});

test('the refuse link opens the first shipped online order, as the approved prototype did', () => {
  const rows = [{ id: 1, status: 'completed' }, { id: 2, status: 'shipped' }, { id: 3, status: 'shipped' }];
  assert.equal(selectedRecord(rows, { open: 'refuse' }, 'online'), rows[1]);
  assert.equal(selectedRecord(rows, { open: 'delivery' }, 'online'), rows[1]);
  assert.equal(selectedRecord(rows.slice(0, 1), { open: 'refuse' }, 'online'), undefined);
});
