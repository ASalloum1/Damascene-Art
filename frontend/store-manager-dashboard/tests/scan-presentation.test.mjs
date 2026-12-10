import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScanPresentation } from '../src/utils/scanPresentation.js';

test('a presentation is latched until sustained absence or a different code', () => {
  const s = createScanPresentation();
  const see = (code, time) => s.observe(code, null, time);
  const miss = (time, name = 'NotFoundException') => s.observe(null, name, time);
  assert.equal(see('QR-DA-001', 0), 'QR-DA-001');
  miss(500); assert.equal(see('QR-DA-001', 1000), null);
  for (let t = 1500; t < 6000; t += 500) assert.equal(see('QR-DA-001', t), null);
  miss(6000); miss(6500, 'ChecksumException'); miss(7000); miss(7500);
  assert.equal(see('QR-DA-001', 8000), null);
  miss(8500); miss(9000); miss(9500);
  assert.equal(see('QR-DA-001', 10000), 'QR-DA-001');
  assert.equal(see('QR-DA-002', 10500), 'QR-DA-002');
  assert.equal(see('QR-DA-001', 11000), 'QR-DA-001');
  miss(11500); miss(14000); miss(14500);
  assert.equal(see('QR-DA-001', 15000), null);
  miss(15500); s.resetAbsence(); miss(16000); miss(16500);
  assert.equal(see('QR-DA-001', 17000), null);
});

// #243: the phone warns about a QR code that is not a store label, as the desktop camera does,
// so the presentation reports it once (latched like any other code) instead of dropping it.
test('a code that is not a store label is reported once, then a store label after it', () => {
  const s = createScanPresentation();
  assert.equal(s.observe(' https://example.com/menu ', null, 0), 'https://example.com/menu');
  assert.equal(s.observe('https://example.com/menu', null, 500), null);
  assert.equal(s.observe('QR-DA-001', null, 1000), 'QR-DA-001');
  assert.equal(s.observe('qr-da-001', null, 1500), null);
});
