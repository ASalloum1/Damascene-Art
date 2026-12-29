import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';

after(close);
const { pieceOf, scenesNamed } = await load('pieces/products.ts');
const { surfaceOf } = await load('lib/surface.ts');

function darkPhoto(t, decode) {
  const { Image, document } = globalThis;
  t.after(() => Object.assign(globalThis, { Image, document }));
  globalThis.Image = class { decode = decode; };
  const ink = { drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(48 * 60 * 4) }) };
  globalThis.document = { createElement: () => ({ getContext: () => ink }) };
}

test('a black rim still gives the mirror finite colour and crop values', async (t) => {
  darkPhoto(t, async () => {});
  const surface = await surfaceOf('/black.jpg');
  assert.ok(Object.values(surface).every(Number.isFinite));
});

test('the next visit retries a photo that failed to decode', async (t) => {
  let attempts = 0;
  darkPhoto(t, async () => { if (++attempts === 1) throw new Error('offline'); });
  await assert.rejects(surfaceOf('/retry.jpg'), /offline/);
  const result = await surfaceOf('/retry.jpg');
  assert.equal(result.x, 0.5);
  assert.equal(attempts, 2);
});

const piece = (id, name, english_name = null) => ({ id, name, english_name });
// The two shops number the same products differently (docs/demo-shop.md).
const trial = [piece(29, 'صندوق بأغصان الصدف الأبيض', 'Box with white shell branches'), piece(34, 'صندوق موزاييك مثمّن', 'Octagonal mosaic box')];
const demo = [piece(6, 'صندوق بأغصان الصدف الأبيض', 'Box with white shell branches'), piece(29, 'دلة نحاس منقوشة', 'Engraved brass coffee pot'), piece(34, 'فنجان قيشاني بحافة حمراء', 'Ceramic cup with a red rim')];

test('a scene finds its own product in every shop, whatever its number', () => {
  assert.equal(pieceOf('shell-box', trial).id, 29);
  assert.equal(pieceOf('shell-box', demo).id, 6);
});
test('a scene whose product is not in the shop has none, rather than another product', () => {
  assert.equal(pieceOf('mosaic-box', demo), undefined);
  assert.equal(pieceOf('mosaic-box', []), undefined);
});
test('one of the two names is enough, and the marks over Arabic letters do not matter', () => {
  assert.equal(pieceOf('mosaic-box', [piece(1, 'صندوق  موزاييك مثمن')]).id, 1);
  assert.equal(pieceOf('mosaic-box', [piece(2, 'علبة جديدة', 'octagonal mosaic box ')]).id, 2);
});
test('a product page asks which scenes are of its product', () => {
  assert.deepEqual(scenesNamed(piece(18, 'صندوق طاولة زهر مطعّم بالصدف')), ['board', 'board-film']);
  assert.deepEqual(scenesNamed(piece(29, 'دلة نحاس منقوشة', 'Engraved brass coffee pot')), []);
});
