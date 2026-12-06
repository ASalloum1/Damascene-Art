import assert from 'node:assert/strict';
import test from 'node:test';
import { productCode } from './productCode.mjs';

// Same numbering as Product::qrCodeForId (QR-DA-005, QR-DA-1234).
test('product code pads the id to at least three digits', () => {
  assert.deepEqual([5, 42, 123, 1234].map(productCode), ['DA-005', 'DA-042', 'DA-123', 'DA-1234']);
});
