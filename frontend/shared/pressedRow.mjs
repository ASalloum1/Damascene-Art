/** A press on a table row that opens its record: not on a button or a field of the row, and not at the end of marking text. */
export function pressedRow(event) {
  return !event.target.closest('button, a, input, select, textarea, label, summary') && !window.getSelection()?.toString();
}
