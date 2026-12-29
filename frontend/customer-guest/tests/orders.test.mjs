import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';
import { failure, standIn } from './support/customer.mjs';

after(close);
const { namesOf, ofOrder, ofRequest } = await load('my-orders/items.ts');
const { addressLine, askForReturn, loadOrders, pastDay, sendInvoice, windowEnded } = await load('orders/orders.ts');
const { orderFacts } = await load('orders/orderFacts.ts');
const { INVOICE_ERRORS, RETURN, RETURN_ERRORS } = await load('orders/words.ts');
const { loadRequests } = await load('requests/sentRequests.ts');
const { ApiError, errorText } = await load('lib/answer.ts');
const { calendarDay } = await load('lib/date.ts');
const order = (part) => ({
  id: 7, order_number: 'ORD-20261208-0258', status: 'completed', placed_at: '2026-12-01T09:00:00Z', created_at: '2026-11-28T09:00:00Z', updated_at: '2026-12-09T09:00:00Z', delivered_at: '2026-12-08T09:00:00Z', payment_method: 'cash_on_delivery', payment_method_label: 'الدفع عند الاستلام', payment_method_label_en: 'Cash on delivery',
  items_count: 1, subtotal: 130, discount: 0, shipping_cost: 0, wrapping_cost: 0, total_price: 130, is_domestic: true, shipping: { street: null, city: 'حمص', country: 'SY', agreed_shipping_price: '4.00', pay_courier_separately: true }, product_carts: [], ...part,
});
const request = (part) => ({
  id: 38, type: 'custom', customer_status: 'pending', created_at: '2026-10-15T07:00:00Z', stage_dates: {}, agreed_price: null, budget: null, contact: null, delivery: null, organization: null, customizations: [], notes: null, photo_url: null,
  items: [{ position: 1, product: { id: 9, name: 'علبة مجوهرات', english_name: 'Jewellery box', image_url: null }, product_name: 'علبة مجوهرات', quantity: 1, description: null }], ...part,
});

const dayOf = ({ day, when }) => [day.slice(0, 10), when];
test('only a delivered order says when it arrived; every other one says when it was ordered', () => {
  assert.deepEqual(dayOf(ofOrder(order(), 'ar')), ['2026-12-08', 'delivered']);
  for (const status of ['new', 'cancelled', 'refused', 'returned']) assert.deepEqual(dayOf(ofOrder(order({ status }), 'ar')), ['2026-12-01', 'ordered'], status);
});
test('a delivery without a saved date shows the day of the order, and says so', () => {
  assert.deepEqual(pastDay(order({ delivered_at: null })), { delivered: false, day: '2026-12-01T09:00:00Z' }); // #253: delivered before that date was kept
  assert.deepEqual(pastDay(order({ status: 'cancelled', placed_at: null })), { delivered: false, day: '2026-11-28T09:00:00Z' });
});
test('a delivered request says the day it arrived, not the day it was sent', () => {
  assert.deepEqual(dayOf(ofRequest(request({ customer_status: 'completed', stage_dates: { completed: '2026-11-12T14:00:00Z' } }), 'ar')), ['2026-11-12', 'delivered']);
  assert.deepEqual(dayOf(ofRequest(request({ customer_status: 'closed' }), 'ar')), ['2026-10-15', 'sent']);
});
test('the list has the number, the names and what the courier takes', () => {
  assert.equal(ofOrder(order({ status: 'shipped' }), 'ar').courier, 4);
  assert.equal(ofOrder(order({ status: 'new', shipping: { city: 'حمص', country: 'SY', street: null, agreed_shipping_price: null, pay_courier_separately: false } }), 'ar').courier, null);
  assert.equal(ofOrder(order(), 'ar').number, 'ORD-20261208-0258');
  assert.deepEqual(namesOf(ofRequest(request(), 'en')), ['Jewellery box']);
  assert.deepEqual(namesOf(ofRequest(request({ items: [{ position: 1, product: null, product_name: null, quantity: 1, description: 'صينية دائرية' }] }), 'ar')), []);
});
test('the address of an order names its postal code, where it has one', () => {
  assert.equal(addressLine({ street: 'Karl-Liebknecht-Straße 58', city: 'Leipzig', zip_code: '04275', country: 'DE' }, 'en'), 'Karl-Liebknecht-Straße 58, Leipzig, 04275, Germany');
  assert.equal(addressLine({ street: 'شارع الدبلان', city: 'حمص', zip_code: null, country: 'SY' }, 'ar'), 'شارع الدبلان، حمص، سوريا');
});

// An unknown status falls back to «جديد», so every status the API sends needs an entry (#297).
test('a refused order reads as refused and stopped, never as a new order', () => {
  for (const [lang, text] of [['ar', 'مرفوض عند الاستلام'], ['en', 'Refused at delivery']]) {
    const { status, stopped, current, stages } = orderFacts(order({ status: 'refused' }), lang);
    assert.deepEqual({ status, stopped, current, stages }, { status: { key: 'refused', text }, stopped: true, current: false, stages: [] });
  }
});
test('delivery completes every stage with its recorded date for orders and special requests', () => {
  const day = '2026-12-10T18:00:00Z';
  for (const { stages } of [ofOrder(order({ tracking_steps: [{ key: 'completed', date: day }] }), 'ar'), ofRequest(request({ customer_status: 'completed', stage_dates: { completed: day } }), 'ar')]) {
    assert.deepEqual(stages.at(-1), { key: 'completed', text: 'تم التسليم', reached: true, here: false, day });
    assert.deepEqual(stages.map(({ reached, here }) => [reached, here]), Array(4).fill([true, false]));
  }
});
test('an order on its way has one stage where it is, and only recorded dates stand under their own stage', () => {
  const tracking_steps = [{ key: 'new', date: '2026-11-30' }, { key: 'processing', date: null }, { key: 'shipped', date: '2026-12-02' }, { key: 'completed', date: null }];
  const { stages } = orderFacts(order({ status: 'shipped', tracking_steps }), 'ar');
  assert.deepEqual(stages.map(({ key, reached, here, day }) => [key, reached, here, day]), [['new', true, false, '2026-11-30'], ['processing', true, false, null], ['shipped', false, true, '2026-12-02'], ['completed', false, false, null]]);
  assert.deepEqual(orderFacts(order({ status: 'shipped' }), 'ar').stages.map(({ day }) => day), [null, null, null, null]);
  for (const status of ['new', 'processing', 'shipped']) assert.deepEqual(orderFacts(order({ status }), 'ar').stages.filter(({ here }) => here).map(({ key }) => key), [status]);
});

test('a refused return posts the chosen unit and reports the conflict in the page language', async (t) => {
  const items = [{ product_cart_id: 24, unit_ordinal: 2, reason: 'arrival_damage', note: null }];
  const { calls } = standIn(t, () => Response.json({ message: 'Internal reason' }, { status: 409 }));
  const error = await failure(askForReturn(12, items));
  assert.deepEqual(calls.map(({ path, method, body }) => ({ path, method, body })), [{ path: '/api/customers/orders/12/return-requests', method: 'POST', body: { items } }]);
  assert.equal(errorText(error, 'ar', RETURN_ERRORS), 'لهذا الطلب طلب إرجاع مفتوح بالفعل، حدّث الصفحة لمتابعته.');
  assert.equal(windowEnded(error), null);
});
test('a return refused after the 3-day window names its last day', async (t) => {
  const message = 'The 3-day return period for this order ended on 2026-12-19.';
  standIn(t, () => Response.json({ message, errors: { return_window: [message] }, return_window: { ends_at: '2026-12-19T20:59:59Z', ends_on: '2026-12-19' } }, { status: 422 }));
  const day = windowEnded(await failure(askForReturn(12, [])));
  assert.equal(day, '2026-12-19');
  assert.equal(RETURN.en.ended(calendarDay(day, 'en')), 'The 3-day return period ended on 19 December 2026.');
  assert.match(RETURN.ar.ended(calendarDay(day, 'ar')), /^انتهت مهلة الإرجاع \(3 أيام\) يوم 19 [ء-ي ]+ 2026\.$/);
});
test('a successful HTTP response without a return reference cannot confirm a submission', async (t) => {
  let data = {};
  standIn(t, () => Response.json({ data }));
  await assert.rejects(askForReturn(12, []), /Missing return reference/);
  data = { request: { reference_code: 'RET-1', status: 'open' } };
  assert.equal((await askForReturn(12, [])).reference_code, 'RET-1');
});

test('a missing list is a load failure, while a genuine empty one stays empty', async (t) => {
  let data = {};
  standIn(t, () => Response.json({ data }));
  await assert.rejects(loadOrders(), /Missing orders/);
  data = { special_orders: null };
  await assert.rejects(loadRequests(), /no requests/);
  data = { orders: [], special_orders: [] };
  assert.deepEqual([await loadOrders(), await loadRequests()], [[], []]);
});
test('the orders stand by the day they were placed, the newest first', async (t) => {
  const placed = (id, created_at, placed_at) => order({ id, created_at, placed_at });
  standIn(t, () => Response.json({ data: { orders: [placed(1, '2026-12-03T09:00:00Z', '2026-12-04T09:00:00Z'), placed(2, '2026-12-01T09:00:00Z', '2026-12-14T11:00:00Z')] } }));
  assert.deepEqual((await loadOrders()).map(({ id }) => id), [2, 1]);
});

test('an invoice sent again returns where it is going, and a refusal says why in the page language', async (t) => {
  let answer = Response.json({ message: 'The invoice is on its way.', data: { email: 'rana@example.com' } }, { status: 202 });
  const { calls } = standIn(t, () => answer);
  assert.equal(await sendInvoice(12), 'rana@example.com');
  assert.deepEqual(calls.map(({ path, method }) => [path, method]), [['/api/customers/orders/12/invoice', 'POST']]);
  for (const [status, code, said] of [
    [429, 'invoice_resend_limit', 'بلغت الحد اليومي لإعادة إرسال فاتورة هذا الطلب. أعد المحاولة غداً.'],
    [409, 'order_cancelled', 'أُلغي هذا الطلب، فلا تُرسل فاتورته.'],
    [503, undefined, 'تعذّر إرسال الفاتورة. أعد المحاولة بعد قليل.'],
  ]) {
    answer = Response.json({ code, message: 'Internal reason' }, { status });
    const error = await failure(sendInvoice(12));
    assert.ok(error instanceof ApiError);
    assert.equal(errorText(error, 'ar', INVOICE_ERRORS), said);
  }
});
