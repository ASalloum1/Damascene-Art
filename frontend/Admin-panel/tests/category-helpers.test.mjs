// Category page wording (#323): counts read correctly in Arabic, and every 422
// the categories API returns becomes a message the admin can act on.
import assert from 'node:assert/strict';
import test from 'node:test';
import { extractCategoryFieldErrors, productCountLabel } from '../src/pages/admin/categories/categoryHelpers.js';

const invalid = (errors, codes) => ({ status: 422, body: { errors, ...(codes ? { codes } : {}) } });

test('a count after a preposition uses the genitive dual «منتجين»', () => {
  assert.equal(productCountLabel(2, false, { afterPreposition: true }), 'منتجين');
  assert.equal(productCountLabel(2, false), 'منتجان');
  assert.equal(productCountLabel(1, false, { afterPreposition: true }), 'منتج واحد');
  assert.equal(productCountLabel(5, false, { afterPreposition: true }), '5 منتجات');
  assert.equal(productCountLabel(2, true, { afterPreposition: true }), '2 products');
  assert.equal(productCountLabel(11, false), '11 منتجاً');
  assert.equal(productCountLabel(100, false), '100 منتج');
  assert.equal(productCountLabel(0, false), 'لا توجد منتجات');
});

test('a reserved «غير مصنف» name is explained in both languages and both fields', () => {
  const reserved = 'The name is reserved for products without a category.';
  assert.equal(extractCategoryFieldErrors(invalid({ name: [reserved] }), false).name, 'الاسم «غير مصنف» محجوز للمنتجات بلا تصنيف. اختر اسماً آخر.');
  assert.equal(extractCategoryFieldErrors(invalid({ name_en: [reserved] }), true).name_en, 'Uncategorized is reserved for products without a category. Choose another name.');
});

test('duplicate and too-long names keep their own messages', () => {
  assert.equal(extractCategoryFieldErrors(invalid({ name: ['The name has already been taken.'] }), false).name, 'يوجد تصنيف بهذا الاسم مسبقاً.');
  assert.equal(extractCategoryFieldErrors(invalid({ name_en: ['The name en field must not be greater than 100 characters.'] }), false).name_en, 'الاسم بالإنجليزية يجب ألا يتجاوز 100 حرف.');
});

test('an order that no longer lists every category asks for a reload', () => {
  const stale = invalid({ category_ids: ['The order must list every category exactly once. Reload the categories and try again.'] });
  assert.equal(extractCategoryFieldErrors(stale, false).category_ids, 'تغيّرت التصنيفات منذ فتح الصفحة. أعدنا تحميلها، فرتّبها من جديد.');
  assert.equal(extractCategoryFieldErrors(stale, true).category_ids, 'The categories changed since the page opened. They were reloaded; reorder them again.');
});

test('the server\'s stable codes pick the message whatever its text says', () => {
  const text = ['قيمة غير صالحة.'];
  const coded = invalid({ name: text, name_en: text }, { name: 'category_name_taken', name_en: 'category_name_reserved' });
  assert.deepEqual(extractCategoryFieldErrors(coded, true), {
    name: 'A category with this name already exists.',
    name_en: 'Uncategorized is reserved for products without a category. Choose another name.',
  });
  assert.equal(extractCategoryFieldErrors(invalid({ name: text }, { name: 'category_name_reserved' }), false).name, 'الاسم «غير مصنف» محجوز للمنتجات بلا تصنيف. اختر اسماً آخر.');
  assert.equal(extractCategoryFieldErrors(invalid({ name_en: text }, { name_en: 'category_name_taken' }), false).name_en, 'يوجد تصنيف بهذا الاسم الإنجليزي مسبقاً.');
  assert.equal(extractCategoryFieldErrors(invalid({ category_ids: text }, { category_ids: 'category_order_stale' }), true).category_ids, 'The categories changed since the page opened. They were reloaded; reorder them again.');
});
