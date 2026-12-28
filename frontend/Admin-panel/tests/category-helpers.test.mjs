// Category page wording (#323): counts read correctly in Arabic, and every 422
// the categories API returns becomes a message the admin can act on.
import assert from 'node:assert/strict';
import test from 'node:test';
import { deletedText, extractCategoryFieldErrors, hidingEffect, moveEffect, productCountLabel, visibilityText } from '../src/pages/admin/categories/categoryHelpers.js';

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

const copper = { name: 'نحاسيات', name_en: 'Copperware', is_active: true, products_count: 12, shop_products_count: 9 };

test('the switch says what customers see after it, with its number', () => {
  assert.equal(visibilityText({ ...copper, is_active: false, shop_products_count: 0 }, false), 'أُخفي «نحاسيات» عن العملاء مع كل منتجاته: 12 منتجاً.');
  assert.equal(visibilityText({ ...copper, is_active: false, products_count: 0, shop_products_count: 0 }, true), '"Copperware" is hidden from customers.');
  assert.equal(visibilityText(copper, false), 'عاد «نحاسيات» إلى المتجر، ويرى العملاء فيه الآن 9 منتجات.');
  assert.equal(visibilityText({ ...copper, shop_products_count: 0 }, false), 'أصبح «نحاسيات» ظاهراً، لكن العملاء لا يرونه حتى يتوفر فيه منتج.');
});

test('the question before hiding a category says how many products leave the store with it', () => {
  assert.match(hidingEffect(copper, false), /مع كل منتجاته: 12 منتجاً\. المعروض لهم منها الآن: 9 منتجات\. /);
  assert.match(hidingEffect({ ...copper, shop_products_count: 0 }, false), /12 منتجاً\. المعروض لهم منها الآن: لا شيء\. /);
  assert.match(hidingEffect({ ...copper, shop_products_count: 12 }, true), /with all its products: 12 products\. Nobody can buy/);
  assert.equal(hidingEffect({ ...copper, products_count: 0, shop_products_count: 0 }, false), 'يختفي التصنيف عن العملاء في الحال. هو فارغ، فلا يخرج معه أي منتج من المتجر.');
});

test('the delete window warns only when the move changes what customers see', () => {
  const hidden = { ...copper, is_active: false };
  assert.equal(moveEffect(copper, null, false), null);
  assert.equal(moveEffect(copper, copper, false), null);
  assert.equal(moveEffect({ ...hidden, products_count: 0 }, null, false), null);
  assert.match(moveEffect(copper, hidden, false), /لن يرى العملاء هذه المنتجات/);
  // Deleting a hidden category never puts its products back in the shop, wherever they move (owner, 2026-12-27).
  assert.match(moveEffect(hidden, null, false), /وتبقى مخفية عن العملاء بعد النقل\. يمكنك إظهار أي منتج منها من صفحة المنتجات/);
  assert.equal(moveEffect(hidden, copper, false), moveEffect(hidden, null, false));
  assert.match(moveEffect(hidden, copper, true), /stay hidden from customers after the move/);
  assert.match(moveEffect(hidden, hidden, false), /وتبقى مخفية عن العملاء، حتى إذا أظهرت ذلك التصنيف لاحقاً/);
});

test('a deleted category says where its products went', () => {
  assert.equal(deletedText(copper, 0, null, false, false), 'حُذف التصنيف «نحاسيات».');
  assert.equal(deletedText(copper, 2, null, false, false), 'حُذف التصنيف «نحاسيات»، ونُقل إلى «غير مصنف» منتجان.');
  assert.equal(deletedText(copper, 2, null, true, false), 'حُذف التصنيف «نحاسيات»، ونُقل إلى «غير مصنف» منتجان. يبقى المنقول مخفياً عن العملاء حتى تُظهره من صفحة المنتجات.');
  const silver = { name: 'فضيات', name_en: null, is_active: true };
  assert.equal(deletedText(copper, 12, silver, false, true), 'Category "Copperware" was deleted. 12 products moved to فضيات.');
  assert.match(deletedText(copper, 2, silver, true, false), /«فضيات» منتجان\. يبقى المنقول مخفياً عن العملاء حتى تُظهره من صفحة المنتجات\.$/);
  assert.match(deletedText(copper, 2, { ...silver, is_active: false }, true, false), /يبقى المنقول مخفياً عن العملاء، حتى إذا أظهرت «فضيات» لاحقاً\.$/);
});
