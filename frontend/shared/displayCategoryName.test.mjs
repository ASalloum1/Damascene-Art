import assert from 'node:assert/strict';
import test from 'node:test';
import { displayCategoryName, productCategoryNames } from './displayCategoryName.mjs';
import { categoryNameOf } from './marketingScene/marketingSceneModel.mjs';

test('a category without an English name falls back to Arabic', () => {
  assert.equal(displayCategoryName({ name: 'مرايا', name_en: ' Mirrors ' }, true), 'Mirrors');
  assert.equal(displayCategoryName({ name: 'مرايا', name_en: '' }, true), 'مرايا');
  assert.equal(displayCategoryName({ name: 'مرايا', name_en: 'Mirrors' }, false), 'مرايا');
  assert.equal(displayCategoryName(null, true), 'Uncategorized');
});

test('a product keeps the Arabic category as its filter value and adds the English one', () => {
  const names = { categoryName: 'مرايا', categoryNameEn: 'Mirrors' };
  // Branch and stores-manager lists send an object, the online list a plain name.
  assert.deepEqual(productCategoryNames({ category: { id: 2, name: 'مرايا', name_en: 'Mirrors' } }), names);
  assert.deepEqual(productCategoryNames({ category: { id: 2, name: 'مرايا', name_en: null }, category_english_name: 'Mirrors' }), names);
  assert.deepEqual(productCategoryNames({ category: 'مرايا', category_english_name: 'Mirrors' }), names);
  assert.deepEqual(productCategoryNames({ category: 'مرايا', category_english_name: null }), { categoryName: 'مرايا', categoryNameEn: 'مرايا' });
  for (const product of [null, {}, { category: null }, { category: '' }]) {
    assert.deepEqual(productCategoryNames(product), { categoryName: '', categoryNameEn: '' });
  }
});

test('the marketing scene catalog names the category in the interface language', () => {
  const product = { category: { name: 'مرايا', name_en: 'Mirrors' } };
  assert.equal(categoryNameOf(product), 'مرايا');
  assert.equal(categoryNameOf(product, true), 'Mirrors');
  assert.equal(categoryNameOf(null, true), '');
});
