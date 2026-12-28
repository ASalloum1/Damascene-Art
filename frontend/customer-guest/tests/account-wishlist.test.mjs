import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';
import { standIn } from './support/customer.mjs';

after(close);
const { change } = await load('account/wishlist.ts');
const { toPiece } = await load('lib/api.ts');

test('a saved product has the price of the catalog', () => {
  const price = (new_price, old_price) => (({ price, was }) => [price, was])(toPiece({ id: 17, name: 'Tray', new_price, old_price }));
  assert.deepEqual(price(null, '37.50'), [37.5, null]);
  assert.deepEqual(price('30.00', '37.50'), [30, 37.5]);
});

test('taking a product out deletes the saved row, not the product, and saving sends the product', async (t) => {
  const { calls } = standIn(t, () => Response.json({ data: { wish_list: { id: 83, product: { id: 17, name: 'Tray', new_price: null, old_price: '37.50' } } } }));
  await change('my:3:wishlist', 17, 82);
  await change('my:3:wishlist', 17, undefined);
  assert.deepEqual(calls.map(({ method, path, body }) => [method, path, body]), [
    ['DELETE', '/api/customers/wish-lists/82', undefined],
    ['POST', '/api/customers/wish-lists', { product_id: 17 }],
  ]);
});
