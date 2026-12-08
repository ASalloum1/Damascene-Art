import assert from 'node:assert/strict';
import test from 'node:test';
import { activeSceneSource, directAddResultToast, sameOriginImagePath, sceneSourceFile } from './sceneSource.mjs';

const ORIGIN = 'http://127.0.0.1:5173';

test('saved storage and api image URLs are read through this origin', () => {
  assert.equal(sameOriginImagePath('http://127.0.0.1:8000/storage/products/a.png?v=2', ORIGIN), '/storage/products/a.png?v=2');
  assert.equal(sameOriginImagePath('http://127.0.0.1:8000/api/staff/scene/marketing/x/preview', ORIGIN), '/api/staff/scene/marketing/x/preview');
  assert.equal(sameOriginImagePath('/storage/products/b.webp', ORIGIN), '/storage/products/b.webp');
  assert.equal(sameOriginImagePath('blob:http://127.0.0.1:5173/abc', ORIGIN), 'blob:http://127.0.0.1:5173/abc');
  assert.equal(sameOriginImagePath('https://cdn.example.com/a.png', ORIGIN), 'https://cdn.example.com/a.png');
});

test('a scene source keeps a local file and fetches a saved photo as a typed file', async () => {
  const local = new File(['x'], 'photo.png', { type: 'image/png' });
  assert.equal(await sceneSourceFile({ id: 'a', file: local }, { origin: ORIGIN }), local);

  const requested = [];
  const fetcher = async (url, init) => {
    requested.push([url, init.credentials]);
    return { ok: true, status: 200, blob: async () => new Blob(['webp'], { type: 'image/webp' }) };
  };
  const file = await sceneSourceFile({ id: 'b', url: 'http://127.0.0.1:8000/storage/p/b.webp', productImageId: 7 }, { origin: ORIGIN, fetcher });
  assert.deepEqual(requested, [['/storage/p/b.webp', 'same-origin']]);
  assert.equal(file.name, 'scene-source-7.webp');
  assert.equal(file.type, 'image/webp');

  const jpeg = await sceneSourceFile({ id: 'c', url: '/storage/c' }, { origin: ORIGIN, fetcher: async () => ({ ok: true, blob: async () => new Blob(['j'], { type: 'image/jpeg' }) }) });
  assert.equal(jpeg.name, 'scene-source-photo.jpg');
  const untyped = await sceneSourceFile({ id: 'd', url: '/storage/d' }, { origin: ORIGIN, fetcher: async () => ({ ok: true, blob: async () => new Blob(['?']) }) });
  assert.equal(untyped.type, 'image/jpeg');
});

test('a failed source photo request rejects with its status', async () => {
  await assert.rejects(
    sceneSourceFile({ id: 'e', url: '/storage/e.png' }, { origin: ORIGIN, fetcher: async () => ({ ok: false, status: 404 }) }),
    (error) => error.status === 404,
  );
});

test('a direct addition with a pending scene publication warns instead of confirming', () => {
  const success = { en: 'Added to the location.', ar: 'أُضيفت الكمية' };
  assert.deepEqual(directAddResultToast({ request: { id: 1 } }, { english: true, success }), { message: 'Added to the location.', type: 'success' });
  assert.deepEqual(directAddResultToast({ request: { id: 1 } }, { english: false, success }), { message: 'أُضيفت الكمية', type: 'success' });
  const pending = { request: { id: 2, scene_publication_pending: true } };
  assert.equal(directAddResultToast(pending, { english: true, success }).type, 'warning');
  assert.match(directAddResultToast(pending, { english: true, success }).message, /marketing scene could not be published/);
  assert.match(directAddResultToast(pending, { english: false, success }).message, /تعذّر نشر المشهد التسويقي/);
});

test('the scene source is the picked photo, else the primary, else the first photo', () => {
  const first = { id: '11', url: '/storage/a.png', isPrimary: false };
  const primary = { id: '12', url: '/storage/b.png', isPrimary: true };
  const third = { id: '13', url: '/storage/c.png', isPrimary: false };
  const gallery = [first, primary, third];
  assert.equal(activeSceneSource(gallery, null), primary);
  assert.equal(activeSceneSource(gallery, '13'), third);
  assert.equal(activeSceneSource(gallery, 'gone'), primary);
  assert.equal(activeSceneSource([first, third], null), first);
  assert.equal(activeSceneSource([], '11'), null);
  assert.equal(activeSceneSource(undefined, null), null);
});
