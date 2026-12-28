import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';

after(close);
const { namesOf, ofOrder, ofRequest } = await load('my-orders/items.ts');
const order = (part) => ({
  id: 7, order_number: 'ORD-20261208-0258', status: 'completed', placed_at: '2026-12-01T09:00:00Z', created_at: '2026-12-01T09:00:00Z', delivered_at: '2026-12-08T09:00:00Z', payment_method: 'cash_on_delivery', payment_method_label: 'الدفع عند الاستلام', payment_method_label_en: 'Cash on delivery',
  items_count: 1, subtotal: 130, discount: 0, shipping_cost: 0, wrapping_cost: 0, total_price: 130, is_domestic: true, shipping: { street: null, city: 'حمص', country: 'SY', agreed_shipping_price: '4.00', pay_courier_separately: true }, product_carts: [], ...part,
});
const request = (part) => ({
  id: 38, type: 'custom', customer_status: 'pending', created_at: '2026-10-15T07:00:00Z', stage_dates: {}, agreed_price: null, budget: null, contact: null, delivery: null, organization: null, customizations: [], notes: null, photo_url: null,
  items: [{ position: 1, product: { id: 9, name: 'علبة مجوهرات', english_name: 'Jewellery box', image_url: null }, product_name: 'علبة مجوهرات', quantity: 1, description: null }], ...part,
});

test('only a delivered order says when it arrived; every other one says when it was ordered', () => {
  assert.deepEqual((({ day, when }) => [day.slice(0, 10), when])(ofOrder(order(), 'ar')), ['2026-12-08', 'delivered']);
  for (const status of ['cancelled', 'refused', 'returned']) assert.deepEqual((({ day, when }) => [day.slice(0, 10), when])(ofOrder(order({ status }), 'ar')), ['2026-12-01', 'ordered'], status);
});
test('a delivered request says the day it arrived, not the day it was sent', () => {
  assert.deepEqual((({ day, when }) => [day.slice(0, 10), when])(ofRequest(request({ customer_status: 'completed', stage_dates: { completed: '2026-11-12T14:00:00Z' } }), 'ar')), ['2026-11-12', 'delivered']);
  assert.deepEqual((({ day, when }) => [day.slice(0, 10), when])(ofRequest(request({ customer_status: 'closed' }), 'ar')), ['2026-10-15', 'sent']);
});
test('the list has the number, the names and what the courier takes', () => {
  assert.equal(ofOrder(order({ status: 'shipped' }), 'ar').courier, 4);
  assert.equal(ofOrder(order({ status: 'new', shipping: { city: 'حمص', country: 'SY', street: null, agreed_shipping_price: null, pay_courier_separately: false } }), 'ar').courier, null);
  assert.equal(ofOrder(order(), 'ar').number, 'ORD-20261208-0258');
  assert.deepEqual(namesOf(ofRequest(request(), 'en')), ['Jewellery box']);
  assert.deepEqual(namesOf(ofRequest(request({ items: [{ position: 1, product: null, product_name: null, quantity: 1, description: 'صينية دائرية' }] }), 'ar')), []);
});
test('the address of an order names its postal code, where it has one', async () => {
  const { addressLine } = await load('orders/orders.ts');
  assert.equal(addressLine({ street: 'Karl-Liebknecht-Straße 58', city: 'Leipzig', zip_code: '04275', country: 'DE' }, 'en'), 'Karl-Liebknecht-Straße 58, Leipzig, 04275, Germany');
  assert.equal(addressLine({ street: 'شارع الدبلان', city: 'حمص', zip_code: null, country: 'SY' }, 'ar'), 'شارع الدبلان، حمص، سوريا');
});
