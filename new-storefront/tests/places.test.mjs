import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { URL } from 'node:url';
import { close, load } from './load.mjs';

after(close);
globalThis.location ??= new URL('http://site.test/');
const { wayIn } = await load('lib/places.ts');

test('signing in from a page leads back to it', () => {
  assert.deepEqual(wayIn({ pathname: '/shop', search: '?category=4', state: null }), { from: '/shop?category=4' });
});
test('signing in from a page of signing in leads on to where the customer was going, never back to the emailed link', () => {
  for (const pathname of ['/check-email', '/activate', '/reset-password', '/confirm-email/', '/login']) assert.deepEqual(wayIn({ pathname, search: '', state: null }), {}, pathname);
  const way = { from: '/products/6', add: { product: 6, count: 2 } };
  assert.deepEqual(wayIn({ pathname: '/check-email', search: '', state: way }), way);
});
