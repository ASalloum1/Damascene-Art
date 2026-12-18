import assert from 'node:assert/strict';
import test from 'node:test';
import { categoryFieldVariant, requestCategoryPayload, requestCategoryStart } from '../shared/requestCategory/requestCategory.mjs';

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

test('a suggested category deleted since starts as «غير مصنف»', () => {
  assert.equal(requestCategoryStart({ type: 'addition', proposal: { category_id: 9 }, proposed_category: null }), '');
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

test('the review variant comes from ?categoryField= and falls back to A', () => {
  assert.equal(categoryFieldVariant('?categoryField=B'), 'B');
  assert.equal(categoryFieldVariant('?tab=x&categoryField=d'), 'D');
  assert.equal(categoryFieldVariant('?categoryField=Z'), 'A');
  assert.equal(categoryFieldVariant(''), 'A');
});
