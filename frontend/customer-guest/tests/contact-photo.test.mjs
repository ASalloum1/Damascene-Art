import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';
import { standIn } from './support/customer.mjs';

after(close);
const { productPhoto } = await load('contact/support.ts');
const DETAILS = '/api/customers/products/details', MAX_BYTES = 5 * 1024 * 1024; // the server's rule for `image`, max:5120
const photo = () => productPhoto(42, new AbortController().signal);
const picture = (body, type) => new Response(body, { headers: { 'Content-Type': type } });
/** The product, and what comes when its first photo is asked for. */
const shop = (t, product, download) => standIn(t, ({ path }) => (path === DETAILS ? Response.json({ data: { product } }) : download())).calls;

test('a contact attachment uses the primary gallery image and keeps its bytes, filename and type', async (t) => {
  const bytes = new Uint8Array([1, 2, 3]);
  const calls = shop(t, { images: ['http://api.test/storage/tray.png', '/storage/other.jpg'] }, () => picture(bytes, 'image/png'));
  const file = await photo();
  assert.deepEqual(calls.map(({ href, body }) => [href, body]), [[`${location.origin}${DETAILS}`, { product_id: 42 }], [`${location.origin}/storage/tray.png`, undefined]]);
  assert.ok(file instanceof File);
  assert.deepEqual([file.name, file.type], ['tray.png', 'image/png']);
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), bytes);
});

test('no product photo means no download and no attachment', async (t) => {
  const calls = shop(t, {}, () => picture('x', 'image/png'));
  assert.equal(await photo(), null);
  assert.deepEqual(calls.map(({ path }) => path), [DETAILS]);
});

test('a photo of the largest size that the server takes is attached', async (t) => {
  shop(t, { image: '/storage/legacy.jpg' }, () => picture(new Uint8Array(MAX_BYTES), 'image/webp'));
  assert.equal((await photo())?.size, MAX_BYTES);
});

for (const [reason, download] of [
  ['failed request', () => new Response('x', { status: 404, headers: { 'Content-Type': 'image/png' } })],
  ['offline', () => { throw new TypeError('offline'); }],
  ['unsupported format', () => picture('gif', 'image/gif')],
  ['oversized file', () => picture(new Uint8Array(MAX_BYTES + 1), 'image/webp')],
]) {
  test(`contact leaves the attachment empty on ${reason}`, async (t) => {
    t.mock.method(console, 'error', () => {});
    const calls = shop(t, { image: '/storage/legacy.jpg' }, download);
    assert.equal(await photo(), null);
    assert.deepEqual(calls.map(({ path }) => path), [DETAILS, '/storage/legacy.jpg']);
  });
}
