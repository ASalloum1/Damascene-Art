// #327: a category shows the staff's English name, else the queued translation, else the
// Arabic name. The server sends both as `name` and `english_name` (null when neither
// English name exists); the storefront picks one by the interface language.
import assert from 'node:assert/strict';
import test from 'node:test';
import { categoryLabel, fetchCategories, fetchCategoryProducts, mapCatalogProduct } from '../src/api/catalogApi.js';

function serve(body) {
  globalThis.fetch = async () => new Response(JSON.stringify({ data: body }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('the English interface shows the English name and falls back to the Arabic one', () => {
  assert.equal(categoryLabel({ name: 'نحاسيات', englishName: 'Copperware' }, true), 'Copperware');
  assert.equal(categoryLabel({ name: 'نحاسيات', englishName: null }, true), 'نحاسيات');
  assert.equal(categoryLabel({ name: 'نحاسيات', englishName: 'Copperware' }, false), 'نحاسيات');
  assert.equal(categoryLabel(null, true), '');
});

test('a category as the API sends it, such as a visual-search result\'s, gets the same label', () => {
  assert.equal(categoryLabel({ id: 1, name: 'نحاسيات', english_name: 'Copperware' }, true), 'Copperware');
  assert.equal(categoryLabel({ id: 1, name: 'نحاسيات', english_name: null }, true), 'نحاسيات');
  assert.equal(categoryLabel({ id: 1, name: 'نحاسيات', english_name: 'Copperware' }, false), 'نحاسيات');
});

test('the category list keeps each English name', async () => {
  serve({ categories: [
    { id: 1, name: 'نحاسيات', english_name: 'Copperware', products_count: 3 },
    { id: 2, name: 'فوانيس', english_name: null, products_count: 1 },
  ] });

  const categories = await fetchCategories('');

  assert.deepEqual(categories, [
    { id: 1, name: 'نحاسيات', englishName: 'Copperware', productCount: 3 },
    { id: 2, name: 'فوانيس', englishName: null, productCount: 1 },
  ]);
});

test("a category's page and a catalog product carry the category's English name", async () => {
  serve({ category: { id: 1, name: 'نحاسيات', english_name: 'Copperware' }, products: [] });

  const { category } = await fetchCategoryProducts('', 1);

  assert.deepEqual(category, { id: 1, name: 'نحاسيات', englishName: 'Copperware' });
  const product = mapCatalogProduct({ id: 7, name: 'صينية', category: { id: 1, name: 'نحاسيات', english_name: 'Copperware' } });
  assert.equal(product.cat, 'نحاسيات');
  assert.equal(product.catEnglish, 'Copperware');
  assert.equal(mapCatalogProduct({ id: 8, name: 'صينية', category: null }).catEnglish, null);
});
