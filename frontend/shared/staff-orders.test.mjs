import test from 'node:test';
import assert from 'node:assert/strict';
import { isInState, label, locationLabel, contact, merchandiseOrder, matchesDateFilter, matchesSearch, foundFor, stateOf, toIsoDay, selectedRecord } from './staff-orders/labels.js';
import { turnOf } from './staff-orders/turn.js';
import { journeySteps } from './staff-orders/journeySteps.js';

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
  // The list under a filter reads what was asked for, never another word.
  assert.deepEqual(found('processing'), [false, false, false, false]);
  assert.deepEqual(found('reserved'), [false, false, false, true]);
});

test('an order in preparation reads by its pieces, for the admin too, who gets them without actions', () => {
  const admin = (status, ...pieces) => ({ status, items: [{ pieces: pieces.map((state) => ({ status: state })) }] });
  assert.equal(stateOf(admin('new', 'reserved')), 'new');
  assert.equal(stateOf(admin('new', 'in_transit')), 'in_transit');
  assert.equal(stateOf(admin('processing', 'received', 'reserved')), 'processing');
  assert.equal(stateOf(admin('processing', 'received', 'replaced')), 'ready');
  assert.equal(stateOf(admin('processing', 'received', 'in_transit', 'shortage')), 'shortage');
  assert.equal(stateOf(admin('new')), 'new');
  assert.equal(stateOf(admin('cancelled', 'in_transit')), 'cancelled');
  const both = admin('processing', 'in_transit', 'shortage');
  // The state is one under every filter; the filter's own find is said beside it.
  assert.equal(stateOf(both), 'shortage');
  assert.equal(foundFor(both, 'in_transit'), 'in_transit');
  for (const wanted of ['shortage', 'ready', 'new', undefined]) assert.equal(foundFor(both, wanted), null, wanted);
});

test('the turn names one actor, by the role that reads it', () => {
  const ar = (arabic) => arabic;
  const piece = (status, name = 'فرع حلب', kind = 'physical', more = {}) => ({ status, source: { name, kind }, ...more });
  const order = (status, pieces, more = {}) => ({ status, items: [{ allocations: pieces }], ...more });
  const mine = (row, role) => turnOf(ar, row, role)?.mine;

  const waiting = order('new', [piece('reserved')]);
  assert.equal(mine(waiting, 'online'), false);
  assert.equal(turnOf(ar, waiting, 'admin').who, 'فرع حلب');
  const warehouse = order('new', [piece('reserved', 'المستودع المركزي', 'warehouse')]);
  assert.equal(mine(warehouse, 'admin'), true);
  assert.equal(mine(warehouse, 'online'), false);

  const coming = order('processing', [piece('in_transit'), piece('reserved', 'فرع حمص')]);
  assert.equal(mine(coming, 'online'), true);
  assert.equal(mine(coming, 'admin'), false);
  assert.deepEqual(turnOf(ar, coming, 'online').also, ['فرع حمص']);

  const short = (alternatives) => order('processing', [piece('shortage', 'فرع حلب', 'physical', { alternatives })]);
  assert.match(turnOf(ar, short([]), 'online').act, /لا مصدر آخر/);
  assert.match(turnOf(ar, short([{ store_id: 1 }]), 'online').act, /مصدر بديل/);
  // The admin's rows do not know the other sources, so neither way out is promised.
  assert.match(turnOf(ar, short(undefined), 'admin').act, /مصدر بديل، أو الاتفاق مع العميل/);

  // Handed over and not counted: they may still arrive, and that is said before the other ways out (ADR 0064).
  const lost = (waiting, alternatives, never_left = false) => order('processing', [piece('shortage', 'فرع حلب', 'physical', { alternatives, missing_transfer: { id: 3, reference: 'TR-000003', waiting, never_left } })]);
  assert.match(turnOf(ar, lost(1, [{ store_id: 1 }]), 'online').act, /^انتظار ما لم يصل من فرع حلب، أو اختيار مصدر بديل$/);
  assert.match(turnOf(ar, lost(1, []), 'online').act, /^انتظار ما لم يصل من فرع حلب\. لا مصدر آخر/);
  assert.match(turnOf(ar, lost(0, []), 'online').act, /^لا مصدر آخر/, 'nothing is waited for once the follow-up is closed');
  // What its place could not find is looked for there, and the customer waits: the online manager chooses another source.
  assert.match(turnOf(ar, lost(1, [{ store_id: 1 }], true), 'online').act, /^اختيار مصدر بديل بعد نقص في فرع حلب$/);

  assert.equal(mine(order('processing', [piece('received')], { can_ship: true, can_cancel: true }), 'online'), true);
  assert.equal(turnOf(ar, order('shipped', [], { can_deliver: true }), 'admin').who, 'شركة الشحن');
  // Only who can record a refusal is asked for the whole outcome.
  assert.match(turnOf(ar, order('shipped', [], { can_deliver: true }), 'admin').act, /الرفض فيسجّله المتجر الإلكتروني/);
  assert.match(turnOf(ar, order('shipped', [], { can_deliver: true, can_refuse: true }), 'online').act, /سجّل النتيجة هنا/);
  // A parcel abroad: nobody can record a refusal, so nobody is told about one.
  for (const role of ['admin', 'online']) {
    const abroad = turnOf(ar, order('shipped', [], { can_deliver: true, can_refuse: false, is_domestic: false }), role).act;
    assert.match(abroad, /سجّل وصوله هنا/, role);
    assert.doesNotMatch(abroad, /الرفض/, role);
  }
  assert.equal(turnOf(ar, order('completed', [piece('received')]), 'online'), null);
  assert.equal(turnOf(ar, order('cancelled', [piece('cancelled_at_source')]), 'online'), null);
  // A cancelled order whose pieces are still on the road waits for them to come back into stock.
  assert.equal(mine(order('cancelled', [piece('in_transit')]), 'online'), true);
  const refused = (kind, received_at) => order('refused', [], { refusal: { id: 7, received_at, destination: { name: 'فرع حلب', kind } } });
  assert.equal(turnOf(ar, refused('physical'), 'online').who, 'فرع حلب');
  assert.equal(mine(refused('online'), 'online'), true);
  // Only who receives the parcel is led to it, by a button beside the sentence.
  assert.equal(turnOf(ar, refused('online'), 'online').parcel, 7);
  assert.equal(turnOf(ar, refused('physical'), 'online').parcel, undefined);
  assert.equal(turnOf(ar, refused('online'), 'admin').parcel, undefined);
  assert.equal(turnOf(ar, refused('physical', '2026-12-26'), 'online'), null);
});

test('the journey stands by its dates, keeps an undated step after the one before it, and ends with what is to come', () => {
  const en = (_, english) => english;
  const money = (value) => `$${value}`;
  const order = {
    status: 'processing', customer: 'Lina', total: 90, payment_method_label: 'نقداً', payment_method_label_en: 'Cash',
    items: [{ allocations: [{ status: 'received', source: { name: 'A' } }, { status: 'in_transit', source: { name: 'B' } }] }],
    journey: [
      { step: 'placed', at: '2026-12-01T08:00:00Z', by: null },
      { step: 'handed_off', at: '2026-12-01T12:00:00Z', by: { name: 'Sami' }, place: 'A', quantity: 2, piece: 1 },
      { step: 'received', at: null, by: null, place: 'A', quantity: 2, piece: 1 },
      { step: 'handed_off', at: '2026-12-01T10:00:00Z', by: { name: 'Rana' }, place: 'B', quantity: 1, piece: 2 },
      { step: 'a_step_from_a_newer_server', at: null, by: null },
    ],
  };
  const steps = journeySteps(en, order, money, true);
  assert.deepEqual(steps.map(({ title }) => title), [
    'Order placed', '1 piece handed over by B', '2 pieces handed over by A', '2 pieces received from A',
    'Pieces reach the online store', 'Parcel to the carrier', 'Delivery to the customer',
  ]);
  assert.deepEqual(steps.map(({ state }) => state), ['done', 'done', 'done', 'done', 'next', 'later', 'later']);
  assert.equal(steps[0].by, 'Lina');
  assert.equal(steps[3].by, undefined);

  const back = { step: 'refunded', at: '2026-12-09T10:00:00Z', by: null, place: 'A', amount: 132 };
  const given = (shipping) => journeySteps(en, { ...order, status: 'returned', journey: [{ ...back, shipping }] }, money, true)[0].more.replace(/[\u2066\u2069]/g, '');
  assert.equal(given(35), '$132 given back, $35 of it for shipping');
  assert.equal(given(0), '$132 given back');

  const finished = journeySteps(en, { ...order, status: 'completed', journey: [{ step: 'delivered', at: null, by: null }] }, money, true);
  assert.equal(finished.length, 1);
  assert.match(finished[0].more, /Cash/);
});

test('the journey joins two products that one person moved together, and names the products of a part of the order only', () => {
  const en = (_, english) => english;
  const moved = (piece, at, place = 'A', by = { id: 7, name: 'Sami' }) => ({ step: 'handed_off', at, by, place, quantity: 1, piece });
  const order = {
    status: 'shipped', customer: 'Lina', items: [
      { product_name: 'Vase', pieces: [{ id: 1 }] }, { product_name: 'Tray', pieces: [{ id: 2 }] }, { product_name: 'Box', pieces: [{ id: 3 }] },
    ],
    journey: [moved(1, '2026-12-01T08:00:05Z'), moved(2, '2026-12-01T08:00:40Z'), moved(3, '2026-12-01T09:30:00Z')],
  };
  const said = (row) => journeySteps(en, row, String, true).filter(({ state }) => state === 'done').map(({ title, more }) => [title, more]);
  assert.deepEqual(said(order), [['2 pieces handed over by A', 'Vase, Tray'], ['1 piece handed over by A', 'Box']]);
  // Another branch or another person in the same minute is another step.
  assert.equal(said({ ...order, journey: [moved(1, '2026-12-01T08:00:05Z'), moved(2, '2026-12-01T08:00:05Z', 'B'), moved(3, '2026-12-01T08:00:05Z', 'A', { id: 8, name: 'Rana' })] }).length, 3);
  const whole = order.journey.map((step) => ({ ...step, at: '2026-12-01T08:00:05Z' }));
  assert.deepEqual(said({ ...order, journey: whole }), [['3 pieces handed over by A', undefined]]);
  assert.deepEqual(said({ ...order, items: order.items.slice(0, 1), journey: order.journey.slice(0, 1) }), [['1 piece handed over by A', undefined]]);
});

test('a product that was handed over again in the same minute is not two products', () => {
  const by = { id: 7, name: 'Sami' };
  const step = (name, second) => ({ step: name, at: `2026-12-01T08:00:${second}Z`, by, place: 'A', quantity: 2, piece: 1 });
  const steps = journeySteps((_, english) => english, {
    status: 'processing', customer: 'Lina', items: [{ allocations: [{ id: 1, status: 'in_transit', source: { name: 'A' } }] }],
    journey: [step('handed_off', '05'), step('handoff_undone', '20'), step('handed_off', '50')],
  }, String, true);
  assert.deepEqual(steps.filter(({ state }) => state === 'done').map(({ title }) => title), ['2 pieces handed over by A', 'A undid the handoff and kept 2 pieces', '2 pieces handed over by A']);
  assert.equal(new Set(steps.map(({ key }) => key)).size, steps.length);
});

test('the journey says what did not arrive and what was taken back, and waits for the missing pieces only while they are looked for', () => {
  const en = (_, english) => english;
  const by = { id: 7, name: 'Sami' };
  const row = (waiting) => ({
    status: 'processing', customer: 'Lina', items: [{ allocations: [{ status: 'shortage', source: { name: 'A' }, missing_transfer: { waiting } }] }],
    journey: [
      { step: 'handed_off', at: '2026-12-01T08:00:00Z', by, place: 'A', quantity: 2, piece: 1 },
      { step: 'handoff_undone', at: '2026-12-01T08:05:00Z', by, place: 'A', quantity: 2, piece: 1 },
      { step: 'missing', at: '2026-12-01T09:00:00Z', by: { id: 9, name: 'Rana' }, place: 'A', quantity: 1, piece: 2 },
    ],
  });
  const steps = journeySteps(en, row(1), String, true);
  assert.deepEqual(steps.slice(0, 4).map(({ title, state }) => [title, state]), [
    ['2 pieces handed over by A', 'done'], ['A undid the handoff and kept 2 pieces', 'done'], ['1 piece from A did not arrive', 'stopped'],
    ['The missing pieces arrive, or another source, or cancelling the order', 'next'],
  ]);
  assert.equal(journeySteps(en, row(0), String, true)[3].title, 'Another source, or cancelling the order');

  const never = row(1);
  never.items[0].allocations[0].missing_transfer.never_left = true;
  assert.equal(journeySteps(en, never, String, true)[3].title, 'Another source, or cancelling the order');
  never.items[0].allocations[0].status = 'reserved';
  never.journey = [{ step: 'found', at: '2026-12-02T09:00:00Z', by, place: 'A', quantity: 2, piece: 2 }];
  assert.deepEqual(journeySteps(en, never, String, true).slice(0, 2).map(({ title, state }) => [title, state]),
    [['2 pieces found at A, to be prepared again', 'done'], ['Preparing at A', 'next']]);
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
