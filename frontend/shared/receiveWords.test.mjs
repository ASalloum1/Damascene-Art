import assert from 'node:assert/strict';
import test from 'node:test';
import { receiveWords } from './receiveWords.mjs';

test('the press that confirms a receipt names how many pieces it records, and one piece needs no number', () => {
  assert.deepEqual([1, 2, 3, 11, 100].map((quantity) => receiveWords(quantity)[0]),
    ['تأكيد الاستلام', 'تأكيد استلام قطعتين', 'تأكيد استلام 3 قطع', 'تأكيد استلام 11 قطعة', 'تأكيد استلام 100 قطعة']);
  assert.deepEqual([1, 3].map((quantity) => receiveWords(quantity)[1]), ['Confirm receipt', 'Confirm receipt of 3 pieces']);
});
