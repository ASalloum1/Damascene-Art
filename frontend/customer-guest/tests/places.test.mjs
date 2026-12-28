import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';

after(close);
const { forgetWay, keepWay, keptWay, wayIn } = await load('lib/places.ts');

test('signing in from a page leads back to it', () => {
  assert.deepEqual(wayIn({ pathname: '/shop', search: '?category=4', state: null }), { from: '/shop?category=4' });
});
test('signing in from a page of signing in leads on to where the customer was going, never back to the emailed link', () => {
  for (const pathname of ['/check-email', '/activate', '/reset-password', '/confirm-email/', '/login']) assert.deepEqual(wayIn({ pathname, search: '', state: null }), {}, pathname);
  const way = { from: '/products/6', add: { product: 6, count: 2 } };
  assert.deepEqual(wayIn({ pathname: '/check-email', search: '', state: way }), way);
});
test('a product that a guest saved goes along to signing in and through the emailed link, and only as a product number', () => {
  const kept = new Map(), way = { from: '/shop?category=4', save: 6 };
  assert.deepEqual(wayIn({ pathname: '/register', search: '', state: way }), way);
  globalThis.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
  keepWay(way, 0);
  assert.deepEqual(keptWay(1), way);
  delete globalThis.localStorage;
  for (const broken of [0, -3, 'x', null, { id: 6 }]) assert.deepEqual(wayIn({ pathname: '/login', search: '', state: { from: '/shop', save: broken } }), { from: '/shop' });
});
test('what a guest wanted waits for the emailed link, which opens a new tab, as long as that link is valid', () => {
  const kept = new Map(), way = { from: '/products/6', add: { product: 6, count: 2 } }, hour = 3_600_000;
  globalThis.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
  keepWay(way, 0);
  assert.deepEqual(keptWay(23 * hour), way);
  assert.deepEqual(keptWay(24 * hour), {});
  keepWay(way, 0);
  keepWay({}, 0); // somebody else makes an account here and wanted nothing
  assert.deepEqual(keptWay(hour), {});
  keepWay(way, 0);
  forgetWay();
  assert.deepEqual(keptWay(hour), {});
  for (const broken of ['{', 'null', '7', JSON.stringify({ from: 'https://elsewhere.example', add: { product: -1 }, until: hour })]) { kept.set('damascene.sign-in.kept-way.v1', broken); assert.deepEqual(keptWay(0), {}, broken); }
  delete globalThis.localStorage;
  keepWay(way); // a browser that keeps nothing
  assert.deepEqual(keptWay(), {});
});
