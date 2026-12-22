import assert from 'node:assert/strict';
import test from 'node:test';

let deviceDark = false;
let onChange;
globalThis.matchMedia = () => ({ get matches() { return deviceDark; }, addEventListener: (_, listener) => { onChange = listener; } });
globalThis.document = { documentElement: { dataset: {} } };
const { showColorMode } = await import('./colorMode.mjs');
const mode = () => document.documentElement.dataset.colorMode;

test('the reader\'s choice wins over the device', () => {
  deviceDark = true;
  const stop = showColorMode('customer', 'light');
  assert.equal(mode(), 'light');
  stop();
});

test('"system" follows the device, also when it changes', () => {
  deviceDark = false;
  const stop = showColorMode('customer', 'system');
  assert.equal(mode(), 'light');
  deviceDark = true;
  onChange();
  assert.equal(mode(), 'dark');
  stop();
});

test('the staff sign-in page keeps the staff choice, then the storefront takes its own back', () => {
  // React runs the inner provider's effect before the outer one.
  const leaveStaff = showColorMode('staff', 'dark');
  const leaveCustomer = showColorMode('customer', 'light');
  assert.equal(mode(), 'dark');
  leaveStaff();
  assert.equal(mode(), 'light');
  leaveCustomer();
});
