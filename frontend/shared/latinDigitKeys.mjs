// A number field takes 0-9 only: what an Arabic keyboard types there disappears without a word. This types the same number
// in 0-9 instead, in every number field of the app.
import { toLatinDecimal } from './toLatinDigits.mjs';

export function typeLatinDigits() {
  document.addEventListener('beforeinput', (event) => {
    if (event.target.type !== 'number' || !event.data) return;
    const latin = toLatinDecimal(event.data);
    if (latin === event.data) return;
    event.preventDefault();
    // The one way to put text in a field that keeps the undo of the browser and tells React about it.
    document.execCommand('insertText', false, latin);
  });
}
