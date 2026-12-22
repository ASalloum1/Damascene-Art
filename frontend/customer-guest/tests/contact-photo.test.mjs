import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadProductPhoto, MAX_IMAGE_BYTES } from '../src/pages/contact/photo.js';

test('a contact attachment uses the primary gallery image and keeps its bytes, filename and type', async (t) => {
  const bytes = new Uint8Array([1, 2, 3]);
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push(url);
    if (url === '/api/customers/products/details') {
      assert.deepEqual(JSON.parse(options.body), { product_id: 42 });
      return Response.json({ data: { product: { images: ['/storage/tray.png?v=2', '/storage/other.jpg'] } } });
    }
    return new Response(bytes, { headers: { 'Content-Type': 'image/png' } });
  });
  const file = await loadProductPhoto('42', new AbortController().signal);
  assert.deepEqual(requests, ['/api/customers/products/details', '/storage/tray.png?v=2']);
  assert.ok(file instanceof File);
  assert.equal(file.name, 'tray.png');
  assert.equal(file.type, 'image/png');
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), bytes);
});

test('no product photo means no download and no attachment', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: { product: {} } }));
  assert.equal(await loadProductPhoto('42', new AbortController().signal), null);
  assert.equal(fetch.mock.callCount(), 1);
});

for (const [reason, download] of [
  ['failed request', () => new Response(null, { status: 404 })],
  ['offline', () => { throw new TypeError('offline'); }],
  ['unsupported format', () => new Response('gif', { headers: { 'Content-Type': 'image/gif' } })],
  ['oversized file', () => new Response(new Uint8Array(MAX_IMAGE_BYTES + 1), { headers: { 'Content-Type': 'image/webp' } })],
]) {
  test(`contact leaves the attachment empty on ${reason}`, async (t) => {
    const fetch = t.mock.method(globalThis, 'fetch', async (url) => url === '/api/customers/products/details'
      ? Response.json({ data: { product: { image: '/storage/legacy.jpg' } } })
      : download());
    assert.equal(await loadProductPhoto('42', new AbortController().signal), null);
    assert.equal(fetch.mock.callCount(), 2);
  });
}
