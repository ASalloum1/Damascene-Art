// A code scanner is a very fast keyboard that ends with Enter. This tells its keys from a hand's.
const CODE = /^QR-DA-\d{3,}$/i;
const PREFIX = /^QR-DA-/i;
const INVOICE = /^POS-\d{1,19}$/i; // the code on a sale's receipt
const LONGEST_PAUSE = 120; // ms between two keys of one scan
// The start of one of our codes is worth a longer wait: a page busy with the last scan can hold a key back.
const STARTED = /^(?:Q|QR|QR-|QR-D|QR-DA|P|PO|POS|POS-)$/i;
const STARTED_PAUSE = 1000;
const STARTED_WAITS = 3; // a hand that types a code pauses at every key, so it is left to its field
const SCAN_PACE = 35; // ms a key on average: no hand types six keys this fast
const SCAN_LENGTH = 6;

/** The key's Latin letter, digit or dash, whatever the keyboard's language: on an Arabic layout a scanner's Q arrives as «ض». */
function physicalKey(code = '') {
  if (code === 'Minus' || code === 'NumpadSubtract') return '-';
  return /^(?:Key|Digit|Numpad)([A-Z0-9])$/.exec(code)?.[1] ?? '';
}

function writeBack(field, value) {
  if (!field || field.value === value) return;
  // React listens to the native setter's `input` event, not to a plain assignment.
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * A keydown listener for the whole page. A scan never presses the focused button and leaves no
 * letters in the focused field, unless the field takes scans itself (`data-takes-scans`).
 *
 * @param {{ onCode: (code: string) => void, onOtherCode: (code: string) => void, onInvoice?: (number: string) => void }} answers —
 *   a product's code, any other code that a scanner read, and the number on a sale's receipt. Without `onInvoice` a
 *   receipt is one of the other codes. An invoice number typed by hand stays in its field.
 */
export function createScannerKeys({ onCode, onOtherCode, onInvoice }) {
  let typed = '';
  let physical = '';
  let startedAt = 0;
  let lastAt = 0;
  let readAt = -Infinity;
  let field = null;
  let before = '';
  let waits = 0;

  function reset() {
    waits = 0;
    typed = '';
    physical = '';
    field = null;
  }

  return function handleKeydown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    // A scanner holds Shift for each capital letter.
    if (['Shift', 'CapsLock', 'AltGraph'].includes(event.key)) return;
    if (event.key === 'Enter') {
      const code = [typed, physical].find((text) => CODE.test(text));
      const scanned = typed.length >= SCAN_LENGTH && (lastAt - startedAt) / (typed.length - 1) <= SCAN_PACE;
      const invoice = onInvoice && scanned && [typed, physical].find((text) => INVOICE.test(text));
      const other = typed;
      const [target, value] = [field, before];
      // Some scanners end with two Enters. The second one belongs to the scan too.
      const second = !typed && event.timeStamp - readAt <= LONGEST_PAUSE;
      reset();
      if (!second && !code && (!scanned || target?.hasAttribute('data-takes-scans'))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (second) return;
      readAt = event.timeStamp;
      writeBack(target, value);
      if (code) onCode(code.toUpperCase());
      else if (invoice) onInvoice(invoice.toUpperCase());
      else onOtherCode(other);
      return;
    }
    if (event.key.length !== 1) {
      reset();
      return;
    }

    // The time the key was pressed. The time this runs is later when the page is busy, which split scans in two.
    const now = event.timeStamp;
    const late = now - lastAt > LONGEST_PAUSE;
    const texts = [typed, physical];
    // Once the field no longer gets the keys, the code is read to its end.
    const ours = texts.some((text) => PREFIX.test(text)) || (waits < STARTED_WAITS && texts.some((text) => STARTED.test(text)));
    if (late && ours && now - lastAt <= STARTED_PAUSE) {
      waits += 1;
      startedAt += now - lastAt; // the wait says nothing about the pace
    } else if (!typed || late) {
      reset();
      startedAt = now;
      field = 'value' in (event.target ?? {}) && event.target.tagName !== 'BUTTON' ? event.target : null;
      before = field?.value ?? '';
    }
    lastAt = now;
    typed += event.key;
    physical += physicalKey(event.code);
    if (typed.length > 64) reset();
    else if (PREFIX.test(typed) || PREFIX.test(physical)) event.preventDefault();
  };
}
