import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';

// What the pages read from an address. Which page an address opens is checked in the browser (storefront-history.e2e.ts).
const { askedLines, MAX_LINES } = await load('requests/lines.ts');
const { readAddress } = await load('contact/useContact.ts');
const { soldOutIn, stopped } = await load('orders/checkoutFacts.ts');
after(close);

const asked = (search) => askedLines(new URLSearchParams(search)).map(({ asked: { id }, quantity }) => [id, quantity]);

test('sold-out products open the custom order with those products', () => {
  assert.deepEqual(asked('?product=42'), [[42, '1']]);
  assert.deepEqual(asked('?product=42,7&quantity=3,1'), [[42, '3'], [7, '1']]);
  // Each is looked up in the shop first: a line says that it still waits, and has a key of its own.
  const lines = askedLines(new URLSearchParams('?product=42,7'));
  assert.deepEqual(lines.map((line) => [line.asked.status, line.product, line.choice]), [['loading', null, ''], ['loading', null, '']]);
  assert.notEqual(lines[0].key, lines[1].key);
});

test('a custom order link opens with what is right in it', () => {
  for (const nothing of ['', '?product=', '?product=abc', '?product=0', '?product=-4', '?product=1.5', '?type=wholesale', '?quantity=3']) assert.deepEqual(asked(nothing), [], nothing);
  // A quantity belongs to the product in its place, also beside one that is wrong or comes twice.
  assert.deepEqual(asked('?product=42,abc,7,42&quantity=-3,5,2,9'), [[42, '1'], [7, '2']]);
  assert.deepEqual(asked(`?product=${Array.from({ length: MAX_LINES + 5 }, (_, at) => at + 1)}`).at(-1), [MAX_LINES, '1']);
});

test('the checkout asks for all the sold-out products together, in the quantities of the cart', () => {
  const line = (id, more = {}) => ({ id, product_id: id, count: 1, customer_visible: true, in_stock: false, quantity_available: false, product: { id, name: `منتج ${id}`, images: [] }, ...more });
  const link = (lines) => stopped({ items: soldOutIn(lines) }, lines, 'ar').ways.map((way) => way.link?.to).find((to) => to?.startsWith('/custom-order'));
  const cart = [
    line(42, { count: 2 }), line(7), { ...line(42), id: 90 }, // one product can be in the cart twice
    line(5, { in_stock: true, quantity_available: true }),
    line(8, { customer_visible: false }), line(9, { product_id: null, product: null, customer_visible: false }), // hidden or deleted: no longer made
  ];
  assert.deepEqual(asked(new URL(link(cart), location.origin).search), [[42, '3'], [7, '1']]);
  assert.equal(link(cart.slice(-2)), undefined);
});

test('only the link of a product, of an order or of a request says what a message to the store is about', () => {
  const none = { conversation: null, asksNew: false, product: null, order: null, request: null };
  assert.deepEqual(readAddress(''), none);
  assert.deepEqual(readAddress('?product=42'), { ...none, product: 42 });
  assert.deepEqual(readAddress('?order=31&new'), { ...none, order: 31, asksNew: true });
  assert.deepEqual(readAddress('?request=49&new'), { ...none, request: 49, asksNew: true });
  assert.deepEqual(readAddress('?conversation=7'), { ...none, conversation: 7 });
  for (const wrong of ['https://example.com/image.jpg', '0', '-4', '1.5', '42abc', '٤٢', '']) {
    assert.deepEqual(readAddress(`?${new URLSearchParams({ conversation: wrong, product: wrong, order: wrong, request: wrong })}`), none, wrong);
  }
});
