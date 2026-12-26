import test from 'node:test';
import assert from 'node:assert/strict';
import { matchingProducts, meantProduct } from '../src/utils/posSearch.mjs';

const box = { id: 1, name: 'صندوق موزاييك مثمّن', qr_code: 'QR-DA-034', available_quantity: 2 };
const plain = { id: 2, name: 'صندوق', qr_code: 'QR-DA-035', available_quantity: 1 };
const gone = { id: 3, name: 'صندوق قديم', qr_code: 'QR-DA-036', available_quantity: 0 };

test('the products at hand answer without vowel marks and by code, the server adds the rest and its quantities win', () => {
  assert.deepEqual(matchingProducts([box, plain], [], ''), [box, plain]);
  assert.deepEqual(matchingProducts([box, plain], [], 'مثمن'), [box]);
  assert.deepEqual(matchingProducts([box, plain], [], 'qr-da-035'), [plain]);
  const sold = { ...box, available_quantity: 1 };
  assert.deepEqual(matchingProducts([box, plain], [sold, gone], 'صندوق'), [sold, plain, gone]);
});

test('Enter means the only match or the name typed in full, and nothing when several fit', () => {
  assert.equal(meantProduct([box], 'مثمن'), box);
  assert.equal(meantProduct([box, plain, gone], 'صندوق'), plain);
  assert.equal(meantProduct([box, plain, gone], 'QR-DA-034'), box);
  assert.equal(meantProduct([box, plain, gone], 'صن'), null);
  assert.equal(meantProduct([], 'صن'), null);
});
