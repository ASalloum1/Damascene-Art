// #327: a category shows the staff's English name, else the queued translation, else the
// Arabic name. The server sends both as `name` and `english_name` (null when neither
// English name exists); the storefront picks one by the interface language.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';
import { standIn } from './support/customer.mjs';

after(close);
const { nameOf } = await load('lib/lang.tsx');
const { shop, toPiece } = await load('lib/api.ts');
const copper = { id: 1, name: 'نحاسيات', english_name: 'Copperware' }, lamps = { id: 2, name: 'فوانيس', english_name: null };

test('the English interface shows the English name and falls back to the Arabic one', () => {
  assert.equal(nameOf(copper, 'en'), 'Copperware');
  assert.equal(nameOf(lamps, 'en'), 'فوانيس');
  assert.equal(nameOf(copper, 'ar'), 'نحاسيات');
});

test('the category list keeps each English name', async (t) => {
  const { calls } = standIn(t, () => Response.json({ data: { categories: [{ ...copper, products_count: 3 }, { ...lamps, products_count: 1 }] } }));
  assert.deepEqual((await shop.categories()).map((one) => [nameOf(one, 'en'), one.products_count]), [['Copperware', 3], ['فوانيس', 1]]);
  assert.deepEqual(calls.map(({ path }) => path), ['/api/customers/categories']);
});

test("a catalog product carries the category's English name", () => {
  assert.equal(nameOf(toPiece({ id: 7, name: 'صينية', category: copper }).category, 'en'), 'Copperware');
  assert.equal(toPiece({ id: 8, name: 'صينية', category: null }).category, null);
});
