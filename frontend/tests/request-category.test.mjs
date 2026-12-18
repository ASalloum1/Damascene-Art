import assert from 'node:assert/strict';
import test from 'node:test';
import { isEditRequest, requestCategoryPayload, requestCategoryStart, requestChangesCategory, requestSuggestsCategory } from '../shared/requestCategory/requestCategory.mjs';

const lanterns = { id: 4, name: 'فوانيس', name_en: 'Lanterns', is_active: false };
const mirrors = { id: 2, name: 'مرايا', name_en: null, is_active: true };

test('an addition starts from the branch suggestion, or «غير مصنف»', () => {
  assert.equal(requestCategoryStart({ type: 'addition', proposal: { category_id: 4 }, proposed_category: lanterns }), '4');
  assert.equal(requestCategoryStart({ type: 'addition', proposal: { category_id: null }, proposed_category: null }), '');
  assert.equal(requestCategoryStart({ type: 'addition', proposal: {}, proposed_category: null }), '');
});

test('an edit request without a suggestion starts from the product category', () => {
  assert.equal(requestCategoryStart({ type: 'modification', proposal: {}, proposed_category: null, product: { category: mirrors } }), '2');
  assert.equal(requestCategoryStart({ type: 'modification', proposal: { category_id: null }, proposed_category: null, product: { category: mirrors } }), '');
});

test('a suggested category deleted since is no suggestion: an addition starts as «غير مصنف»', () => {
  const item = { type: 'addition', proposal: { category_id: 9 }, proposed_category: null };
  assert.equal(requestSuggestsCategory(item), false);
  assert.equal(requestCategoryStart(item), '');
});

test('an edit request whose suggested category was deleted starts from the product category and sends no change', () => {
  const item = { type: 'modification', proposal: { category_id: 9 }, proposed_category: null, product: { category: mirrors } };
  assert.equal(requestSuggestsCategory(item), false);
  assert.equal(requestCategoryStart(item), '2');
  assert.deepEqual(requestCategoryPayload(item, '2'), {});
  assert.deepEqual(requestCategoryPayload(item, '4'), { category_id: '4' });
});

test('an older addition without a category key suggests nothing and starts as «غير مصنف»', () => {
  const item = { type: 'addition', proposal: { name: 'سجادة' }, proposed_category: null };
  assert.equal(requestSuggestsCategory(item), false);
  assert.equal(requestCategoryStart(item), '');
  assert.deepEqual(requestCategoryPayload(item, ''), { category_id: '' });
});

test('a branch that chose «غير مصنف» suggests it, for an addition and an edit', () => {
  assert.equal(requestSuggestsCategory({ type: 'addition', proposal: { category_id: null }, proposed_category: null }), true);
  assert.equal(requestSuggestsCategory({ type: 'modification', proposal: { category_id: null }, proposed_category: null, product: { category: mirrors } }), true);
});

test('only a modification is an edit request', () => {
  assert.equal(isEditRequest({ type: 'modification' }), true);
  assert.equal(isEditRequest({ type: 'addition' }), false);
  assert.equal(isEditRequest(null), false);
});

test('an addition always sends the reviewer category, with «غير مصنف» as an empty string', () => {
  const item = { type: 'addition', proposal: { category_id: 4 }, proposed_category: lanterns };
  assert.deepEqual(requestCategoryPayload(item, '4'), { category_id: '4' });
  assert.deepEqual(requestCategoryPayload(item, ''), { category_id: '' });
});

test('an edit request sends a category only when suggested or changed by the reviewer', () => {
  const unchanged = { type: 'modification', proposal: {}, proposed_category: null, product: { category: mirrors } };
  assert.deepEqual(requestCategoryPayload(unchanged, '2'), {});
  assert.deepEqual(requestCategoryPayload(unchanged, ''), { category_id: '' });
  const suggested = { type: 'modification', proposal: { category_id: 4 }, proposed_category: lanterns, product: { category: mirrors } };
  assert.deepEqual(requestCategoryPayload(suggested, '4'), { category_id: '4' });
});

test('an edit request proposes a category change only when its suggestion differs from the current category', () => {
  const moves = { type: 'modification', proposal: { category_id: 4 }, proposed_category: lanterns, product: { category: mirrors } };
  assert.equal(requestChangesCategory(moves), true);
  const clears = { type: 'modification', proposal: { category_id: null }, proposed_category: null, product: { category: mirrors } };
  assert.equal(requestChangesCategory(clears), true);
  // The same category as the card reads as «no change», and the review sends none unless the reviewer changes it.
  const keeps = { type: 'modification', proposal: { category_id: 2 }, proposed_category: mirrors, product: { category: mirrors } };
  assert.equal(requestChangesCategory(keeps), false);
  assert.equal(requestCategoryStart(keeps), '2');
  assert.deepEqual(requestCategoryPayload(keeps, '2'), {});
  assert.deepEqual(requestCategoryPayload(keeps, '4'), { category_id: '4' });
  const keepsUncategorized = { type: 'modification', proposal: { category_id: null }, proposed_category: null, product: { category: null } };
  assert.equal(requestChangesCategory(keepsUncategorized), false);
  assert.equal(requestChangesCategory({ type: 'modification', proposal: {}, proposed_category: null, product: { category: mirrors } }), false);
});

test('an addition with a suggestion always proposes it', () => {
  assert.equal(requestChangesCategory({ type: 'addition', proposal: { category_id: 4 }, proposed_category: lanterns }), true);
  assert.equal(requestChangesCategory({ type: 'addition', proposal: { category_id: null }, proposed_category: null }), true);
  assert.equal(requestChangesCategory({ type: 'addition', proposal: {}, proposed_category: null }), false);
});
