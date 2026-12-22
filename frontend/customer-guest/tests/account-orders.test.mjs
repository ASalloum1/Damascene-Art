import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.window = { location: { origin: 'https://store.test' } };
globalThis.document = { cookie: 'XSRF-CUSTOMER=test' };
const { loadOrders, progressSteps, resendInvoice, returnWindowEndedText, stepDates, submitReturnRequest } = await import('../src/pages/customerAccount/orders/useOrders.js');
const { loadLatestOrders } = await import('../src/pages/customerAccount/account/useAccountData.js');
const { orderStatus } = await import('../src/pages/customerAccount/orderStatus.js');

// An unknown status falls back to «جديد», so every status the API sends needs an entry (#297).
test('a refused order reads as refused and stopped, never as a new order', () => {
  assert.deepEqual(orderStatus('refused'), { ar: 'مرفوض عند الاستلام', en: 'Refused at delivery', tone: 'error', step: -1 });
});

test('delivery completes every step with its recorded date for orders and special requests', () => {
  const date = '2026-12-10T18:00:00Z';
  const order = { tracking_steps: [{ key: 'completed', date }] };
  const request = { stage_dates: { completed: date } };
  for (const dates of [stepDates(order), request.stage_dates]) {
    const steps = progressSteps(3, dates);
    assert.deepEqual(steps.at(-1), { key: 'completed', current: false, complete: true, date });
    assert.ok(steps.every((step) => step.complete && !step.current));
  }
});

test('a shipped order still has one current step and delivery remains upcoming', () => {
  const steps = progressSteps(2, {});
  assert.deepEqual(steps.filter((step) => step.current).map((step) => step.key), ['shipped']);
  assert.equal(steps[3].complete, false);
  assert.equal(steps[3].date, undefined);
});

test('only recorded dates appear under their own order stage, even when a prior date is missing', () => {
  const order = {
    updated_at: '2026-12-10',
    tracking_steps: [
      { key: 'new', date: '2026-11-30' },
      { key: 'processing', date: null },
      { key: 'shipped', date: '2026-12-02' },
      { key: 'completed', date: null },
    ],
  };
  assert.deepEqual(stepDates(order), { new: '2026-11-30', shipped: '2026-12-02' });
  assert.deepEqual(stepDates(null), {});
});

test('a refused return posts the chosen unit and reports the conflict in the page language', async (t) => {
  const items = [{ product_cart_id: 24, unit_ordinal: 2, reason: 'arrival_damage', note: null }];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(new URL(url).pathname, '/api/customers/orders/12/return-requests');
    assert.equal(init.method, 'POST');
    assert.deepEqual(JSON.parse(init.body), { items });
    return Response.json({ message: 'Internal reason' }, { status: 409 });
  });
  const result = await submitReturnRequest({ baseUrl: '', buildRequestInit: (init) => init }, 12, items);
  assert.deepEqual(result, { ok: false, message: 'لهذا الطلب طلب إرجاع مفتوح بالفعل، حدّث الصفحة لمتابعته.' });
});

test('a return refused after the 3-day window names its last day and closes the window', async (t) => {
  const message = 'The 3-day return period for this order ended on 2026-12-19.';
  t.mock.method(globalThis, 'fetch', async () => Response.json(
    { message, errors: { return_window: [message] }, return_window: { ends_at: '2026-12-19T20:59:59Z', ends_on: '2026-12-19' } },
    { status: 422 },
  ));
  const result = await submitReturnRequest({ baseUrl: '', buildRequestInit: (init) => init }, 12, [
    { product_cart_id: 24, unit_ordinal: 1, reason: 'customer_preference' },
  ]);
  assert.deepEqual(result, {
    ok: false,
    message: 'انتهت مهلة الإرجاع (3 أيام) يوم 19 ديسمبر 2026.',
    returnWindow: { ends_at: '2026-12-19T20:59:59Z', ends_on: '2026-12-19', open: false },
  });
  assert.equal(returnWindowEndedText('2026-12-19', 'en'), 'The 3-day return period ended on December 19, 2026.');
});

test('a successful HTTP response without a return reference cannot confirm a submission', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: {} }));
  const result = await submitReturnRequest({ baseUrl: '', buildRequestInit: (init) => init }, 12, [
    { product_cart_id: 24, unit_ordinal: 1, reason: 'store_error' },
  ]);
  assert.equal(result.ok, false);
});

test('a missing orders collection is retryable, while a genuine empty list stays empty', async (t) => {
  const api = { baseUrl: '', buildRequestInit: (init) => init };
  const signal = new AbortController().signal;
  const get = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: {} }));
  await assert.rejects(loadOrders(api, signal));
  get.mock.mockImplementation(async () => Response.json({ data: { orders: [] } }));
  assert.deepEqual(await loadOrders(api, signal), []);
});

test('an invalid special-orders response is a load failure, not an empty requests section', async (t) => {
  const { loadSentRequests } = await import('../src/pages/myOrders/useSentRequests.js');
  const api = { baseUrl: '', buildRequestInit: (init) => init };
  const signal = new AbortController().signal;
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: { special_orders: null } }));
  await assert.rejects(loadSentRequests(api, signal));
});

test('«آخر الطلبات» dates each order by when it was placed, like «طلباتي» and the order page', async (t) => {
  const api = { baseUrl: '', buildRequestInit: (init) => init };
  const order = { id: 7, created_at: '2026-12-01T09:00:00Z', placed_at: '2026-12-14T11:00:00Z' };
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: { orders: [order] } }));
  const [latest] = await loadLatestOrders(api, new AbortController().signal);
  assert.equal(latest.date, order.placed_at);
});

test('an invoice sent again returns where it is going, and a refusal says why in the page language', async (t) => {
  const answers = [
    Response.json({ message: 'The invoice is on its way.', data: { email: 'rana@example.com' } }, { status: 202 }),
    Response.json({ code: 'invoice_resend_limit', message: 'Internal reason' }, { status: 429 }),
    Response.json({ code: 'order_cancelled', message: 'Internal reason' }, { status: 409 }),
    Response.json({ message: 'Internal reason' }, { status: 503 }),
  ];
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(new URL(url).pathname, '/api/customers/orders/12/invoice');
    assert.equal(init.method, 'POST');
    return answers.shift();
  });
  const send = () => resendInvoice({ baseUrl: '', buildRequestInit: (init) => init }, 12);
  assert.deepEqual(await send(), { ok: true, email: 'rana@example.com' });
  assert.deepEqual(await send(), { ok: false, cancelled: false, message: 'بلغت الحد اليومي لإعادة إرسال فاتورة هذا الطلب. حاول مرة أخرى غداً.' });
  assert.deepEqual(await send(), { ok: false, cancelled: true, message: 'أُلغي هذا الطلب، فلا تُرسل فاتورته.' });
  assert.deepEqual(await send(), { ok: false, cancelled: false, message: 'تعذّر إرسال الفاتورة. حاول مرة أخرى بعد قليل.' });
});
