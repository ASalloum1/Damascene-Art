import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';

after(close);
const { cartAfter, linePicture, tooMany } = await load('lib/cart.ts');
const { lineName, soldOutIn, stopped, toOrder } = await load('orders/checkoutFacts.ts');
const line = (id, part = {}) => ({
  id, product_id: id, count: 1, current_unit_price: 10, current_sum_price: 10, in_stock: true, quantity_available: true, max_quantity: 5, customer_visible: true,
  product: { id, name: `منتج ${id}`, english_name: `Product ${id}`, image: null }, ...part,
});
const deleted = line(9, { product_id: null, product: null, in_stock: false, quantity_available: false, max_quantity: 0, customer_visible: false });
const cart = (...lines) => ({ items_count: lines.length, subtotal: 30, discount: 0, total: 30, product_carts: lines, cart: { coupon_name: null }, payment_method: 'cash_on_delivery' });

test('a product the store deleted has a name to show in the cart and at checkout', () => {
  assert.equal(linePicture(deleted), null);
  assert.equal(lineName(deleted, 'ar'), 'منتج غير متوفر');
  const [, gone] = toOrder(cart(line(1), deleted), null, 'ar').products;
  assert.equal(gone.name, 'منتج غير متوفر');
  assert.equal(gone.sum, null);
  assert.ok(gone.soldOut);
  const why = stopped({ items: soldOutIn([line(1), deleted]) }, [line(1), deleted], 'ar');
  assert.deepEqual(why.products.map(({ name }) => name), ['منتج غير متوفر']);
  assert.equal(toOrder(cart(deleted, { ...deleted, id: 10 }), null, 'ar').products.length, 2); // two deleted products are not one
  assert.ok(!JSON.stringify(why.ways).includes('custom-order')); // the store no longer makes it (ADR 0056)
});
test('a sold-out line does not close the way to the checkout, a quantity that is too high does', () => {
  assert.equal(tooMany([line(1), line(2, { in_stock: false, quantity_available: false }), deleted]).length, 0);
  assert.equal(tooMany([line(1, { count: 3, quantity_available: false })]).length, 1);
  assert.equal(tooMany([line(1, { count: 3 }), { ...line(1, { count: 3 }), id: 7 }]).length, 1); // the limit is for the product, not for the line
});
test('a sold-out line names the custom order and the store as ways on', () => {
  const lines = [line(1), line(2, { count: 3, in_stock: false, quantity_available: false })], { ways } = stopped({ items: soldOutIn(lines) }, lines, 'ar');
  assert.ok(ways.some((way) => way.link?.to === '/custom-order?product=2&quantity=3'));
  assert.ok(ways.some((way) => way.link?.to === '/contact?product=2'));
});
test('the answer of a change is the cart from then on', () => {
  const now = { ...cart(line(1), line(2), line(3)), cart: { coupon_name: 'DAMASCUS10' } };
  const next = cartAfter(now, { coupon_name: 'DAMASCUS10', total_price_before_coupon: '30.10', total_price_after_coupon: 27.09, price_review_required: false, price_review_token: 'a', product_carts: [line(1, { count: 2 }), line(3)] });
  assert.deepEqual([next.items_count, next.subtotal, next.discount, next.total], [3, 30.1, 3.01, 27.09]);
  assert.deepEqual(next.product_carts.map(({ id }) => id), [1, 3]);
  assert.equal(next.cart.coupon_name, 'DAMASCUS10');
  assert.equal(next.payment_method, 'cash_on_delivery');
});
