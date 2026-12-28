import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';

after(close);
const { averageOf } = await load('lib/rate.ts');

test('a card says the same average as the page of the product', () => {
  // The list brings 49/12 as it is; the page's summary says 4.1.
  assert.deepEqual([49 / 12, 4.25, 4.95, 5, 1, 4.04].map(averageOf), [4.1, 4.3, 5, 5, 1, 4]);
});
