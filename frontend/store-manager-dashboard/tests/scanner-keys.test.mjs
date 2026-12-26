import test from 'node:test';
import assert from 'node:assert/strict';
import { createScannerKeys } from '../src/utils/scannerKeys.mjs';

// The browser parts the reader touches, nothing more.
class FakeInput {
  #value = '';
  tagName = 'INPUT';
  attributes = [];
  get value() { return this.#value; }
  set value(text) { this.#value = text; }
  hasAttribute(name) { return this.attributes.includes(name); }
  dispatchEvent() { this.inputs = (this.inputs ?? 0) + 1; }
}
const ARABIC = { Q: 'ض', R: 'ق', D: 'ي', A: 'ش' };

/** Types like a keyboard: `pace` ms a key, `shift` before capitals, letters of the layout. */
function type(text, { field = null, pace = 8, shift = false, arabic = false, enter = true } = {}) {
  const heard = { codes: [], others: [] };
  const keydown = createScannerKeys({ onCode: (code) => heard.codes.push(code), onOtherCode: (code) => heard.others.push(code) });
  let time = 1000;
  const press = (key, code) => {
    let prevented = false;
    let stopped = false;
    keydown({ key, code, timeStamp: time, target: field ?? { tagName: 'BUTTON', value: '' }, preventDefault: () => { prevented = true; }, stopImmediatePropagation: () => { stopped = true; } });
    if (field && !prevented && key.length === 1) field.value += key;
    return { prevented, stopped };
  };
  for (const char of text) {
    const letter = /[a-z]/i.test(char);
    if (shift && /[A-Z]/.test(char)) press('Shift', 'ShiftLeft');
    press(arabic && ARABIC[char] ? ARABIC[char] : char, letter ? `Key${char.toUpperCase()}` : char === '-' ? 'Minus' : `Digit${char}`);
    time += pace;
  }
  return { ...heard, enter: enter ? press('Enter', 'Enter') : null };
}

test('a product code is read with Shift before its capitals, in small letters and on an Arabic keyboard', () => {
  for (const options of [{}, { shift: true }, { arabic: true }, { pace: 100 }]) {
    const scan = type('QR-DA-019', options);
    assert.deepEqual(scan.codes, ['QR-DA-019'], JSON.stringify(options));
    assert.deepEqual(scan.enter, { prevented: true, stopped: true }, 'its Enter presses no button');
  }
  assert.deepEqual(type('qr-da-019').codes, ['QR-DA-019']);
});

test('a scan leaves the focused field as it was', () => {
  const field = new FakeInput();
  field.value = '120';
  assert.deepEqual(type('6291041500213', { field }).others, ['6291041500213']);
  assert.equal(field.value, '120');
  type('QR-DA-019', { field });
  assert.equal(field.value, '120');
});

test('a field that takes scans keeps another code and its Enter, and still gives a product code to the invoice', () => {
  const field = new FakeInput();
  field.attributes = ['data-takes-scans'];
  const coupon = type('PREVIEW20', { field });
  assert.deepEqual([coupon.others, field.value, coupon.enter.prevented], [[], 'PREVIEW20', false]);
  field.value = '';
  assert.deepEqual(type('QR-DA-019', { field }).codes, ['QR-DA-019']);
  assert.equal(field.value, '');
});

test('a hand that types and presses Enter is not a scanner', () => {
  const field = new FakeInput();
  const hand = type('mosaic box', { field, pace: 60 });
  assert.deepEqual([hand.codes, hand.others, hand.enter.prevented, field.value], [[], [], false, 'mosaic box']);
  assert.deepEqual(type('QR-DA-019', { pace: 200 }).codes, []);
});
