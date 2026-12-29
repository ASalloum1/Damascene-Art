import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';

after(close);
const { copyUnder, turned, turnOf, wayOf } = await load('parts/swipe.ts');

test('the next photo: the finger goes to the right in Arabic and to the left in English', () => {
  assert.deepEqual([turnOf(80, 5, true), turnOf(-80, 5, true)], [1, -1]);
  assert.deepEqual([turnOf(80, 5, false), turnOf(-80, 5, false)], [-1, 1]);
});
test('a photo turns from 36 pixels on, and only when the finger went more across than up or down', () => {
  assert.deepEqual([turnOf(35, 0, true), turnOf(36, 0, true), turnOf(-35, 0, false), turnOf(-36, 0, false)], [0, 1, 0, 1]);
  assert.deepEqual([turnOf(60, 60, true), turnOf(60, -90, true), turnOf(60, -59, true)], [0, 0, 1]);
});
test('a finger that hardly moves is still pressing; then it goes across the photos or along the page', () => {
  assert.deepEqual([wayOf(0, 0), wayOf(9, 0), wayOf(-6, 7)], [null, null, null]);
  assert.deepEqual([wayOf(10, 0), wayOf(-12, 8), wayOf(3, 14), wayOf(-12, -12)], ['across', 'across', 'page', 'page']);
});
test('after the last photo comes the first, and before the first the last', () => {
  assert.deepEqual([turned(4, 1, 5), turned(0, -1, 5), turned(1, 1, 5), turned(0, 1, 2), turned(0, -1, 2)], [0, 4, 2, 1, 1]);
});
test('only a photo of a product has a small copy to stand under it: a photo that a customer sent is asked for once', () => {
  assert.deepEqual(copyUnder('/storage/product-images/1/0.jpg'), { backgroundImage: 'url("/storage/product-images/1/0-480.webp")' });
  assert.equal(copyUnder('/api/customers/requests/7/photo'), undefined);
});
