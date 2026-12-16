import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.window = { location: { origin: 'https://store.test' } };
globalThis.document = { cookie: 'XSRF-CUSTOMER=test' };
const { loadOrders, stepDates, submitReturnRequest } = await import('../src/pages/customerAccount/orders/useOrders.js');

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
