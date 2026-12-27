/**
 * A press on a table row that opens its record: not on a button or a field of the row, not in a menu that opened from it
 * (React sends its clicks up here too), and not at the end of marking text.
 */
export function pressedRow(event) {
  return event.currentTarget.contains(event.target) && !event.target.closest('button, a, input, select, textarea, label, summary') && !window.getSelection()?.toString();
}
