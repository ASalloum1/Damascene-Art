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
const ARABIC = { Q: 'ض', R: 'ق', D: 'ي', A: 'ش', P: 'ح', O: 'خ', S: 'س' };

/** Types like a keyboard: `pace` ms a key, the keys `stall.at` held back by `stall.ms`, `shift` before capitals, letters of the layout. */
function type(text, { field = null, pace = 8, shift = false, arabic = false, enter = true, invoices = false, again = null, stall = null } = {}) {
  const heard = { codes: [], others: [], invoices: [] };
  const keydown = createScannerKeys({ onCode: (code) => heard.codes.push(code), onOtherCode: (code) => heard.others.push(code),
    ...(invoices ? { onInvoice: (code) => heard.invoices.push(code) } : {}) });
  let time = 1000;
  const press = (key, code) => {
    let prevented = false;
    let stopped = false;
    keydown({ key, code, timeStamp: time, target: field ?? { tagName: 'BUTTON', value: '' }, preventDefault: () => { prevented = true; }, stopImmediatePropagation: () => { stopped = true; } });
    if (field && !prevented && key.length === 1) field.value += key;
    return { prevented, stopped };
  };
  for (const [index, char] of [...text].entries()) {
    if (stall?.at.includes(index)) time += stall.ms;
    const letter = /[a-z]/i.test(char);
    if (shift && /[A-Z]/.test(char)) press('Shift', 'ShiftLeft');
    press(arabic && ARABIC[char] ? ARABIC[char] : char, letter ? `Key${char.toUpperCase()}` : char === '-' ? 'Minus' : `Digit${char}`);
    time += pace;
  }
  const first = enter ? press('Enter', 'Enter') : null;
  time += again ?? 0;
  return { ...heard, enter: first, second: again === null ? null : press('Enter', 'Enter') };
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

test('a scan stays one scan when the page holds its keys back', () => {
  for (const at of [[1], [2], [3], [6], [8], [1, 2, 4], [2, 6, 7, 8]]) {
    const field = new FakeInput();
    field.value = 'box';
    const scan = type('QR-DA-034', { field, stall: { at, ms: 600 } });
    assert.deepEqual([scan.codes, scan.others, field.value], [['QR-DA-034'], [], 'box'], `keys ${at}`);
  }
  assert.deepEqual(type('POS-000027', { invoices: true, stall: { at: [3], ms: 600 } }).invoices, ['POS-000027']);
  // A name that begins like a code is a name.
  const field = new FakeInput();
  assert.deepEqual([type('quartz', { field, pace: 90, stall: { at: [1], ms: 600 } }).others, field.value], [[], 'quartz']);
});

test('a hand that types and presses Enter is not a scanner', () => {
  const field = new FakeInput();
  const hand = type('mosaic box', { field, pace: 60 });
  assert.deepEqual([hand.codes, hand.others, hand.enter.prevented, field.value], [[], [], false, 'mosaic box']);
  const code = new FakeInput();
  assert.deepEqual([type('QR-DA-019', { field: code, pace: 200 }).codes, code.value], [[], 'QR-DA-019']);
  code.value = '';
  assert.deepEqual([type('QR-DA-019', { field: code, pace: 130 }).codes, code.value], [[], 'QR-DA-019']);
});

test('the code on a receipt is an invoice where the page asks for invoices, and any other code elsewhere', () => {
  for (const options of [{}, { shift: true }, { arabic: true }]) {
    const field = new FakeInput();
    const scan = type('POS-000027', { ...options, field, invoices: true });
    assert.deepEqual([scan.invoices, scan.codes, scan.others, field.value], [['POS-000027'], [], [], ''], JSON.stringify(options));
    assert.deepEqual(scan.enter, { prevented: true, stopped: true });
  }
  assert.deepEqual(type('pos-27', { invoices: true }).invoices, ['POS-27']);
  assert.deepEqual(type('QR-DA-019', { invoices: true }).codes, ['QR-DA-019']);
  assert.deepEqual([type('POS-000027').invoices, type('POS-000027').others], [[], ['POS-000027']]);
});

test('a hand that types an invoice number keeps it in the field with its Enter', () => {
  const field = new FakeInput();
  const hand = type('POS-27', { field, pace: 180, invoices: true });
  assert.deepEqual([hand.invoices, field.value, hand.enter.prevented], [[], 'POS-27', false]);
});

test('the second Enter of a scanner that sends two presses nothing, and a later one is a hand', () => {
  assert.deepEqual(type('QR-DA-019', { again: 4 }).second, { prevented: true, stopped: true });
  assert.deepEqual(type('QR-DA-019', { again: 400 }).second, { prevented: false, stopped: false });
});
