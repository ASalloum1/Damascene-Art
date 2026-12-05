import assert from 'node:assert/strict';
import test from 'node:test';
import { countWords } from './countWords.mjs';

test('Arabic counts use singular, dual, plural and accusative forms', () => {
  assert.deepEqual([1, 2, 3, 10, 11].map((n) => countWords('item', n)), ['بند واحد', 'بندان', '3 بنود', '10 بنود', '11 بنداً']);
});

test('English counts agree in number', () => {
  assert.equal(countWords('request', 1, 'en'), '1 request');
  assert.equal(countWords('product', 2, 'en'), '2 products');
});
