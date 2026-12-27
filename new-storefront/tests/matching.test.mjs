import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';

after(close);
const { shownOf } = await load('find/matching.ts');
const match = { product: { id: 66, name: 'فازة قيشاني زرقاء', price: 88, in_stock: false, thumbnail_url: 'http://api.test/storage/a.jpg', category: null }, product_image_id: 3, matched_image_url: null, similarity_score: 0.9, rank: 1 };

test('a sold-out product that looks like the photo is shown as one, with its English name when it is known', () => {
  assert.deepEqual(shownOf(match, [], 'ar'), { id: 66, name: 'فازة قيشاني زرقاء', picture: '/storage/a.jpg', price: 88, inStock: false });
  assert.equal(shownOf(match, [{ id: 66, name: 'فازة قيشاني زرقاء', english_name: 'Blue ceramic vase' }], 'en').name, 'Blue ceramic vase');
  assert.equal(shownOf(match, [], 'en').name, 'فازة قيشاني زرقاء');
});
