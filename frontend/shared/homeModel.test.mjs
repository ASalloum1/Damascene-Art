import assert from 'node:assert/strict';
import test from 'node:test';
import { ageOf, blocksOf, countedRight, hourText, oldestSince, paceLine, paceOf, storeRows, sumOf, thingsIn, tillSum, totalOf, withFinished, workGroups } from './home/homeModel.mjs';

const sum = (lines) => lines.reduce((total, line) => total + line.cents, 0);

const branch = {
  kind: 'branch',
  sales: { today_sales: '832.20' },
  receivables: { receivable_amount: '247.00', in_transit_amount: '50.00', under_review_amount: '20.00' },
  treasury: {
    opening_balance: '2460.51', pos_sales: '832.20', net_pos_sales: '820.10', other_branch_inflows: '500.00', online_settlements_received: '160.00', pos_returns: '12.10',
    online_returns_paid: '407.00', operating_expenses: '35.45', other_branch_outflows: '0.00', net_management_impact: '-100.00', calculated_balance: '3398.16',
  },
};
const online = {
  kind: 'online',
  sales: { today_sales: '9544.80', direct_daily_net_sales: '9444.80', net_sales: '9037.80' },
  treasury: {
    opening_balance: '0.00', recorded_cash_inflows: '1000.00', direct_shipping_refunds: '100.00', operating_expenses: '0.00', other_non_settlement_outflows: '0.00',
    paid_to_branches_today: '300.00', net_management_impact: '0.00', calculated_balance: '600.00',
  },
};

test('the lines of the till add up to the figure under them', () => {
  for (const site of [branch, online]) {
    const { total, lines } = tillSum(site, 'ar');
    assert.equal(sum(lines), total);
    assert.ok(!lines.some((line) => line.key === 'rest'), 'every line is known');
  }
  assert.equal(tillSum(branch, 'ar').total, 339816);
  assert.deepEqual(tillSum(branch, 'en').lines.map((line) => line.cents), [246051, 83220, 50000, 16000, -1210, -40700, -3545, -10000]);
});

test('a movement of a kind the till does not know is a line of its own, never a wrong sum', () => {
  const { total, lines } = tillSum({ ...online, treasury: { ...online.treasury, calculated_balance: '587.75' } }, 'ar');
  assert.equal(sum(lines), total);
  assert.deepEqual(lines.at(-1), { key: 'rest', label: 'حركات أخرى', cents: -1225 });
});

test('a till without a balance shows no sum, and an empty day still shows its first two lines', () => {
  assert.deepEqual(tillSum({ kind: 'branch', treasury: { calculated_balance: null } }, 'ar'), { total: null, lines: [] });
  const quiet = tillSum({ kind: 'branch', treasury: { opening_balance: '0.00', calculated_balance: '0.00' } }, 'ar');
  assert.deepEqual(quiet.lines.map((line) => [line.key, line.cents]), [['opening', 0], ['sales', 0]]);
});

test('the stores table adds up to the figures over it', () => {
  const rows = storeRows([online, branch]);
  assert.equal(sumOf(rows, 'sales'), 903780 + 82010);
  assert.equal(sumOf(rows, 'refunds'), 10000 + 1210 + 40700);
  assert.equal(sumOf(rows, 'till'), 60000 + 339816);
  assert.equal(sumOf(rows, 'due'), 19700, 'money on its way is not owed twice (#76)');
});

test('a till that was counted right stays right after later sales, and a short one stays short', () => {
  const site = (state, variance_at_count) => ({ cash_count_status: { state, variance_at_count } });
  assert.deepEqual([site('matched', '0.00'), site('stale', '0.00'), site('stale', '-10.00'), site('mismatch', '-10.00'), site('none')].map(countedRight), [true, true, false, false, false]);
});

test('a group says how many wait in all, not how many rows came', () => {
  const task = (key, id, since) => ({ key, id, since });
  const groups = workGroups('branch', {
    counts: { orders_awaiting_handoff: 26, order_allocations_awaiting_handoff: 40, branch_settlements_awaiting_receipt: 1 },
    tasks: [task('order_allocations_awaiting_handoff', 'a', '2026-12-26T08:00:00Z'), task('branch_settlements_awaiting_receipt', 'b', '2026-12-25T08:00:00Z'), task('unknown', 'c', '2020-01-01T00:00:00Z')],
  });
  assert.deepEqual(groups.map((group) => [group.total, group.tasks.length]), [[26, 1], [1, 1], [0, 0], [0, 0], [0, 0]]);
  assert.equal(totalOf(groups), 27);
  assert.equal(oldestSince(groups), '2026-12-25T08:00:00Z');
  assert.equal(oldestSince(workGroups('online', null)), null);
});

test('one order is one thing to do, however many of its products wait', () => {
  const task = (id, ref, order_ref) => ({ key: 'warehouse_allocations_awaiting_handoff', id, ref, action_payload: { order_ref } });
  const group = workGroups('admin', {
    counts: { warehouse_allocations_awaiting_handoff: 9, warehouse_orders_awaiting_handoff: 6 },
    tasks: [task('a', 'WH-1', 'ORD-1'), task('b', 'WH-2', 'ORD-2'), task('c', 'WH-3', 'ORD-1')],
  }).find(({ key }) => key === 'warehouse_allocations_awaiting_handoff');
  assert.deepEqual([group.total, group.more, thingsIn(group, group.tasks)], [6, 4, 2]);
  const rows = group.tasks.map((item) => ({ task: item }));
  assert.deepEqual(blocksOf({ ...group, rows }).map((block) => [block.id, block.rows.map((row) => row.task.id)]), [['ORD-1', ['a', 'c']], ['ORD-2', ['b']]]);
  const requests = { ...workGroups('admin', null).find(({ key }) => key === 'product_requests_awaiting_review'), rows };
  assert.equal(blocksOf(requests).length, 3, 'other work stands by itself');
});

test('a hand-over keeps its place and its way back for as long as the server names it, and other finished work leaves', () => {
  const task = (id) => ({ id: `task-${id}`, item_id: id, key: 'allocations_awaiting_handoff' });
  const group = (...ids) => ({ key: 'allocations_awaiting_handoff', tasks: ids.map(task) });
  const said = (rows) => rows.map(({ task: { item_id: id }, done, kept, canUndo }) => [id, done ? 'done' : 'waits', ...(kept ? [canUndo ? 'undo' : 'gone'] : [])]);
  const before = { handed_over: [] };
  const handed = { task: task(2), at: 1, seen: before, released: false, kept: true };

  // Pressed, and the next answer is not there yet: the row that the server still lists is the one that was handed over.
  assert.deepEqual(said(withFinished(group(1, 2, 3), before, [handed])), [[1, 'waits'], [2, 'done', 'undo'], [3, 'waits']]);
  const after = { handed_over: [2] };
  assert.deepEqual(said(withFinished(group(1, 3), after, [handed])), [[1, 'waits'], [2, 'done', 'undo'], [3, 'waits']]);
  assert.deepEqual(said(withFinished(group(1, 3), after, [{ ...handed, released: true }]))[1], [2, 'done', 'undo'], 'the pointer has left the list');
  // The online store counted it: the row still says that it went, without a way back.
  assert.deepEqual(said(withFinished(group(1, 3), { handed_over: [] }, [handed]))[1], [2, 'done', 'gone']);

  // Taken back: it waits where it stood, once, before and after the server lists it again.
  const undone = { ...handed, undoneIn: after };
  assert.deepEqual(said(withFinished(group(1, 3), after, [undone])), [[1, 'waits'], [2, 'waits'], [3, 'waits']]);
  assert.deepEqual(said(withFinished(group(1, 2, 3), { handed_over: [] }, [undone])), [[1, 'waits'], [2, 'waits'], [3, 'waits']]);
  // Somebody else took it back.
  assert.deepEqual(said(withFinished(group(1, 2, 3), { handed_over: [] }, [handed]))[1], [2, 'waits']);

  // Two in a row, the later one pressed first: both stand where they stood.
  const both = [{ ...handed, task: task(3), at: 2 }, { ...handed, task: task(1), at: 0 }];
  assert.deepEqual(said(withFinished(group(2), { handed_over: [1, 3] }, both)).map(([id]) => id), [1, 2, 3]);

  const received = { ...handed, kept: false };
  assert.deepEqual(said(withFinished(group(1, 3), {}, [received]))[1], [2, 'done']);
  assert.deepEqual(said(withFinished(group(1, 3), {}, [{ ...received, released: true }])), [[1, 'waits'], [3, 'waits']]);
});

test('how long something waits, in words', () => {
  const now = '2026-12-26T12:00:00Z';
  const ar = (since) => ageOf(since, now, 'ar').text;
  assert.deepEqual(['2026-12-26T11:59:40Z', '2026-12-26T11:59:00Z', '2026-12-26T11:58:00Z', '2026-12-26T11:00:00Z', '2026-12-26T10:00:00Z', '2026-12-26T01:00:00Z', '2026-12-25T12:00:00Z', '2026-12-24T11:00:00Z', '2026-12-12T11:00:00Z'].map(ar),
    ['الآن', 'منذ دقيقة', 'منذ دقيقتين', 'منذ ساعة', 'منذ ساعتين', 'منذ 11 ساعة', 'منذ يوم', 'منذ يومين', 'منذ 14 يوماً']);
  assert.equal(ageOf('2026-12-26T10:00:00Z', now, 'en').text, '2 hours ago');
  assert.deepEqual([ageOf('2026-12-25T12:00:01Z', now, 'ar').late, ageOf('2026-12-25T12:00:00Z', now, 'ar').late], [false, true]);
  assert.equal(ageOf(null, now, 'ar'), null);
});

const hours = (from, ...values) => Array.from({ length: 24 }, (_, hour) => String(values[Math.min(hour - from, values.length - 1)] ?? 0));

test('today stands against the same hour last week, and says so when it cannot', () => {
  const pace = { today_amount: '832.20', last_week_same_time: '402.50', last_week_amount: '2132.50', last_week_date: '2026-12-19' };
  assert.deepEqual([paceOf(pace, 'ar').percent, paceOf(pace, 'ar').text], [107, 'السبت الماضي حتى هذه الساعة: $402.50']);
  assert.equal(paceOf(pace, 'en').text, 'Last Saturday by this hour: $402.50');
  const early = paceOf({ ...pace, last_week_same_time: '0.00' }, 'ar');
  assert.deepEqual([early.percent, early.comparable, early.text], [null, true, 'لم تكن هناك مبيعات السبت الماضي حتى هذه الساعة']);
  const none = paceOf({ ...pace, last_week_same_time: '0.00', last_week_amount: '0.00' }, 'ar');
  assert.deepEqual([none.percent, none.comparable, none.text], [null, false, 'لا مبيعات السبت الماضي للمقارنة']);
  assert.equal(paceOf({ ...pace, last_week_same_time: '0.00', last_week_amount: '0.00' }, 'en').text, 'No sales last Saturday to compare with');
  assert.equal(paceOf(undefined, 'ar'), null);
});

test('the line of today ends now, and that of last week goes on to the end of its day', () => {
  const pace = { today_hours: hours(9, 100, 250).slice(0, 12), last_week_hours: hours(9, 50, 50, 50, 500) };
  const line = paceLine(pace, '2026-12-26T08:30:00Z', 'Asia/Damascus'); // 11:30 in the shop
  assert.deepEqual([line.from, line.to], [9, 15]);
  assert.deepEqual(line.today.map((point) => [point.hour, point.cents]), [[9, 0], [10, 10000], [11, 25000], [11.5, 25000]]);
  assert.deepEqual(line.then.at(-1), { x: 1, y: 1, hour: 15, cents: 50000 });
  assert.equal(line.today.at(-1).y, 0.5);
  assert.ok(line.ticks.every((tick) => tick.x >= 0 && tick.x <= 1));
  assert.equal(paceLine({ today_hours: ['0.00'], last_week_hours: hours(0) }, '2026-12-26T08:30:00Z'), null, 'two empty days draw nothing');
});

test('the hours of the axis', () => {
  assert.deepEqual([0, 9, 12, 20, 24].map((hour) => hourText(hour, false)), ['12 ص', '9 ص', '12 م', '8 م', '12 ص']);
  assert.equal(hourText(20, true), '8 PM');
});
