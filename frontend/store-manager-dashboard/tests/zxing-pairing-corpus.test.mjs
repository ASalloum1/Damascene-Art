// Decoder gate for patches/zxing-library-0.23.0.patch (#173, #183).
//
// Pairing QR data can contain a finder-like pattern that ZXing takes for a
// corner. A fixed 40-image corpus missed this; a few hundred random payloads
// at several sizes show it at once. Every image here must decode exactly.
//
// Node resolves `@zxing/library` to its CJS build. The patch changes the CJS
// and ESM builds identically, and `npm run verify:zxing-patch` checks both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import {
  BinaryBitmap,
  HybridBinarizer,
  QRCodeReader,
  RGBLuminanceSource,
} from '@zxing/library';
import { ERROR_CORRECTION_LEVEL, QUIET_ZONE_MODULES } from '../src/utils/qrCodeImage.js';

const SEED = 0x183;
const PAYLOAD_COUNT = 600;
const SECRET_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const PIXELS_PER_MODULE = [2, 3, 4];
// PhonePairingControls.jsx renders the pairing code at this density, and the
// browser scales it to the displayed size.
const PAIRING_PIXELS_PER_MODULE = 2;
// Non-integer display sizes of the 2 px/module image.
const SMOOTHED_WIDTHS = [150, 352];

// mulberry32: small, deterministic, good enough for corpus generation.
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pairingPayloads(count, random) {
  const payloads = [];
  for (let i = 0; i < count; i += 1) {
    const port = 10000 + Math.floor(random() * 55536);
    let secret = '';
    for (let j = 0; j < 64; j += 1) {
      secret += SECRET_ALPHABET[Math.floor(random() * SECRET_ALPHABET.length)];
    }
    payloads.push(`http://127.0.0.1:${port}/store/phone-scanner#${secret}`);
  }
  return payloads;
}

// Luminance of module (mx, my) in quiet-zone coordinates: 0 dark, 255 light.
function moduleLuminance(modules, mx, my) {
  const x = mx - QUIET_ZONE_MODULES;
  const y = my - QUIET_ZONE_MODULES;
  if (x < 0 || y < 0 || x >= modules.size || y >= modules.size) return 255;
  return modules.get(y, x) ? 0 : 255;
}

function drawCrisp(modules, pixelsPerModule) {
  const width = (modules.size + QUIET_ZONE_MODULES * 2) * pixelsPerModule;
  const pixels = new Uint8ClampedArray(width * width);
  for (let y = 0; y < width; y += 1) {
    const my = Math.floor(y / pixelsPerModule);
    for (let x = 0; x < width; x += 1) {
      pixels[y * width + x] = moduleLuminance(modules, Math.floor(x / pixelsPerModule), my);
    }
  }
  return { pixels, width };
}

// Bilinear resize of a crisp image to `width`, like canvas drawImage smoothing.
function resize({ pixels: source, width: sourceWidth }, width) {
  const scale = sourceWidth / width;
  const pixels = new Uint8ClampedArray(width * width);
  const last = sourceWidth - 1;
  const at = (x, y) => source[Math.min(last, Math.max(0, y)) * sourceWidth + Math.min(last, Math.max(0, x))];
  for (let y = 0; y < width; y += 1) {
    const sy = (y + 0.5) * scale - 0.5;
    const y0 = Math.floor(sy);
    const fy = sy - y0;
    for (let x = 0; x < width; x += 1) {
      const sx = (x + 0.5) * scale - 0.5;
      const x0 = Math.floor(sx);
      const fx = sx - x0;
      const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
      const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
      pixels[y * width + x] = Math.round(top * (1 - fy) + bottom * fy);
    }
  }
  return { pixels, width };
}

function decode(reader, { pixels, width }) {
  const source = new RGBLuminanceSource(pixels, width, width);
  try {
    return reader.decode(new BinaryBitmap(new HybridBinarizer(source))).getText();
  } catch (error) {
    return `${error?.constructor?.name || 'Error'}: ${error?.message || ''}`;
  } finally {
    reader.reset();
  }
}

test(`${PAYLOAD_COUNT} seeded pairing payloads decode exactly at every drawn size`, () => {
  const payloads = pairingPayloads(PAYLOAD_COUNT, seededRandom(SEED));
  const renderings = [
    ...PIXELS_PER_MODULE.map((ppm) => ({ label: `${ppm} px/module`, draw: (m) => drawCrisp(m, ppm) })),
    ...SMOOTHED_WIDTHS.map((width) => ({ label: `${width} px smoothed`, draw: (m) => resize(drawCrisp(m, PAIRING_PIXELS_PER_MODULE), width) })),
  ];
  const reader = new QRCodeReader();
  const failures = [];

  for (const payload of payloads) {
    const { modules } = QRCode.create(payload, { errorCorrectionLevel: ERROR_CORRECTION_LEVEL });
    for (const { label, draw } of renderings) {
      const decoded = decode(reader, draw(modules));
      if (decoded !== payload) failures.push({ label, payload, decoded });
    }
  }

  assert.equal(
    failures.length,
    0,
    `${failures.length} of ${payloads.length * renderings.length} images did not decode exactly:\n`
      + failures.map(({ label, payload, decoded }) => `  [${label}] ${payload} -> ${decoded}`).join('\n'),
  );
});
