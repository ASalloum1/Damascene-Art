import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.window = { location: { origin: 'https://store.test' } };
globalThis.document = { cookie: 'XSRF-CUSTOMER=test' };
const { loadWishlist } = await import('../src/pages/customerAccount/wishlist/useWishlistPage.js');
const { setWishlisted } = await import('../src/hooks/useWishlist.js');

test('the wishlist uses catalog pricing and deletes the saved row, not the product', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([init.method, new URL(url).pathname]);
    return Response.json({ data: { wish_lists: [
      { id: 82, products_id: 17, product: { id: 17, name: 'Tray', new_price: null, old_price: '37.50' } },
    ] } });
  });

  const [product] = await loadWishlist('', 3, new AbortController().signal);
  assert.equal(product.price, 37.5);
  assert.equal(product.oldPrice, null);
  await setWishlisted('', product.id, false);
  assert.deepEqual(calls, [
    ['GET', '/api/customers/wish-lists'],
    ['DELETE', '/api/customers/wish-lists/82'],
  ]);
});

test('a failed wishlist read gives the customer localized copy, without the server message', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ message: 'Internal error' }, { status: 500 }));
  await assert.rejects(loadWishlist('', 3, new AbortController().signal), {
    message: 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.',
  });
});
