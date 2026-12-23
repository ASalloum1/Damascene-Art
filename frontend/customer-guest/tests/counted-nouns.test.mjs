// The storefront counts its nouns by the shared rule in countWords.mjs (#179). These counts once said
// «11 عناوين» and «100 منتجاً».
import assert from 'node:assert/strict';
import test from 'node:test';
import { HEADER_COPY } from '../src/components/header/headerCopy.js';
import { reviewCountLabel } from '../src/components/reviews/reviewCopy.js';
import { getVisualSearchPageCopy } from '../src/components/visualSearch/visualSearchPageCopy.js';
import { ADDRESSES_COPY } from '../src/pages/customerAccount/addresses/addressesCopy.js';
import { sentRequestsCopyFor } from '../src/pages/myOrders/sentRequestsModel.js';

const COUNTS = [1, 2, 3, 11, 100, 103];

test('Arabic counts agree with their noun on every storefront screen', () => {
  const screens = [
    [HEADER_COPY.ar.cartLabel, ['السلة: منتج واحد', 'السلة: منتجان', 'السلة: 3 منتجات', 'السلة: 11 منتجاً', 'السلة: 100 منتج', 'السلة: 103 منتجات']],
    [ADDRESSES_COPY.ar.count, ['عنوان واحد', 'عنوانان', '3 عناوين', '11 عنواناً', '100 عنوان', '103 عناوين']],
    [getVisualSearchPageCopy(false).count, ['منتج واحد مشابه', 'منتجان مشابهان', '3 منتجات مشابهة', '11 منتجاً مشابهاً', '100 منتج مشابه', '103 منتجات مشابهة']],
    [(n) => reviewCountLabel(false, n), ['تقييم واحد', 'تقييمان', '3 تقييمات', '11 تقييماً', '100 تقييم', '103 تقييمات']],
    [sentRequestsCopyFor(false).products, ['منتج واحد', 'منتجان', '3 منتجات', '11 منتجاً', '100 منتج', '103 منتجات']],
  ];
  for (const [label, expected] of screens) assert.deepEqual(COUNTS.map((n) => label(n)), expected);
});

test('nothing to count keeps its own words', () => {
  assert.equal(HEADER_COPY.ar.cartLabel(0), 'السلة فارغة');
  assert.equal(HEADER_COPY.en.cartLabel(0), 'Cart is empty');
  assert.equal(reviewCountLabel(false, 0), 'لا تقييمات');
});

test('English counts use the singular for one', () => {
  assert.deepEqual([1, 2].map(HEADER_COPY.en.cartLabel), ['Cart: 1 product', 'Cart: 2 products']);
  assert.deepEqual([1, 2].map(ADDRESSES_COPY.en.count), ['1 address', '2 addresses']);
  assert.deepEqual([1, 2].map((n) => reviewCountLabel(true, n)), ['1 review', '2 reviews']);
});
