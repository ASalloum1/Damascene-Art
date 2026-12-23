import assert from 'node:assert/strict';
import test from 'node:test';
import { draftChanged } from './draftChanged.mjs';
import { productDraftErrors } from './productDraft.mjs';

const fields = ['name', 'details', 'price', 'quantity', 'store_id'];
const wrong = (draft) => Object.keys(productDraftErrors(draft, { english: true, fields }));
const filled = { name: 'Copper tray', details: 'Engraved', price: '185.50', quantity: '3', store_id: '2' };

test('a product form names each empty field in the language of the page', () => {
  const empty = { name: '  ', details: '', price: '', quantity: '', store_id: '' };
  assert.deepEqual(wrong(empty), fields);
  assert.equal(productDraftErrors(empty, { english: true, fields }).name, 'Enter the product name.');
  assert.equal(productDraftErrors(empty, { english: false, fields }).name, 'أدخل اسم المنتج.');
  assert.deepEqual(productDraftErrors(empty, { english: true, fields: ['quantity'] }), { quantity: 'Enter a whole quantity of at least 1.' });
});

test('a filled product form has no message, and a free product is allowed', () => {
  assert.deepEqual(wrong(filled), []);
  assert.deepEqual(wrong({ ...filled, price: '0' }), []);
  assert.deepEqual(wrong({ ...filled, price: '.5' }), []);
});

test('a price and a quantity the server or the money format would not keep are named', () => {
  for (const price of ['-1', '10.999', '1e3', 'ten']) assert.deepEqual(wrong({ ...filled, price }), ['price'], price);
  for (const quantity of ['0', '-2', '1.5', '1e2']) assert.deepEqual(wrong({ ...filled, quantity }), ['quantity'], quantity);
});

test('a draft counts as changed only while it differs from what the form opened with', () => {
  const opened = { name: 'Tray', price: '10' };
  assert.equal(draftChanged({ name: 'Tray', price: '10' }, opened), false);
  assert.equal(draftChanged({ name: 'Tray', price: '12' }, opened), true);
  assert.equal(draftChanged({ name: 'Tray', note: '' }, opened), false);
  assert.equal(draftChanged({ name: 'Tray', note: 'Fragile' }, opened), true);
  assert.equal(draftChanged({}, opened), false, 'a closed form asks nothing');
});
