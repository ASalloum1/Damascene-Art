import test from 'node:test';
import assert from 'node:assert/strict';
import { label, locationLabel, contact, merchandiseOrder, matchesDateFilter, toIsoDay, selectedRecord } from './staff-orders/labels.js';

test('staff labels translate custody and named locations without replacing branch names', () => {
  const en = (_, english) => english;
  const ar = (arabic) => arabic;
  assert.equal(label(en, 'in_transit'), 'In transit');
  assert.equal(label(ar, 'shortage'), 'نقص قيد التحقق');
  assert.equal(label(en, 'refused'), 'Refused at delivery');
  assert.equal(label(ar, 'refused'), 'مرفوض عند الاستلام');
  assert.equal(label(en, 'unknown'), '—');
  assert.equal(locationLabel(en, 'المستودع المركزي'), 'Central warehouse');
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
