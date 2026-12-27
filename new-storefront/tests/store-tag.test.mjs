import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';

after(close);
const { asksOn, shortNumber } = await load('account/storeRating.ts');
const { riseOver } = await load('account/useStoreQuestion.ts');

test('the tag stays away from an order in progress, products, forms, addresses and signing in', () => {
  for (const page of ['/cart', '/checkout', '/confirmation', '/products/12', '/custom-order', '/repair', '/repair/7', '/repair/sent/7', '/scene-editor', '/contact', '/addresses', '/login', '/login/google', '/register', '/check-email', '/activate', '/forgot-password', '/reset-password', '/confirm-email', '/Cart', '/cart/']) {
    assert.equal(asksOn(page, false), false, page);
  }
  for (const page of ['/', '/shop', '/search', '/categories/3', '/account', '/wishlist', '/reviews', '/return-policy']) assert.equal(asksOn(page, false), true, page);
});
test('the orders have their own button: no tag there, but the window that the button opens', () => {
  for (const page of ['/orders', '/orders/12', '/tracking/12']) assert.deepEqual([asksOn(page, false), asksOn(page, true)], [false, true], page);
  assert.equal(asksOn('/checkout', true), false);
});
test('the tag shows the end of the order number, and a number of another kind as it is', () => {
  assert.equal(shortNumber('ORD-20261221-0280'), '0280');
  assert.equal(shortNumber('ORD-20261221-1234567'), '1234567');
  assert.equal(shortNumber('1042'), '1042');
  assert.equal(shortNumber('WEB-77-B'), 'WEB-77-B');
});
test('the tag rises only as far as the keyboard covers it', () => {
  assert.equal(riseOver(838, { offsetTop: 0, height: 844, scale: 1 }), 0);
  assert.equal(riseOver(838, { offsetTop: 0, height: 508, scale: 1 }), 330);
  assert.equal(riseOver(838, { offsetTop: 120, height: 508, scale: 1 }), 210);
  assert.equal(riseOver(838, { offsetTop: 200, height: 400, scale: 2 }), 0);
});
