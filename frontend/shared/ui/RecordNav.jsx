import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import styles from './RecordNav.module.css';

const TYPING = 'input, textarea, select, [contenteditable]';
const WINDOW = 'dialog, [role="dialog"], [role="alertdialog"]';

/**
 * ‹ and › in the head of a record opened beside its list (#404), and the keys K and J for the same: the record before
 * and after it without going back to the list.
 *
 * @param {{ index: number, before?: object, after?: object }} place — from `useNeighbours`
 * @param {number} total
 * @param {function} onSelect — takes the record to open
 * @param {string} previous, next — the names of the two buttons
 */
export default function RecordNav({ place: { index, before, after }, total, onSelect, previous, next }) {
  const nav = useRef(null);

  useEffect(() => {
    function onKey(event) {
      const step = { KeyK: before, KeyJ: after }[event.code];
      if (!step || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (event.target.closest?.(TYPING)) return;
      // Only while the record itself is on top, not a question, a menu or a photo above it.
      const focus = document.activeElement;
      if (focus !== document.body && focus.closest(WINDOW) !== nav.current?.closest(WINDOW)) return;
      event.preventDefault();
      onSelect(step);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [before, after, onSelect]);

  // aria-disabled keeps the focus on the button at the ends of the list; `disabled` would throw it off.
  const step = (to, name, key, Icon) => (
    <button type="button" className={styles.step} aria-label={name} title={`${name} (${key})`} aria-disabled={!to} onClick={() => to && onSelect(to)}>
      <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
  // A record alone in its list has nowhere to go.
  if (!before && !after) return null;
  return (
    <div className={styles.nav} ref={nav}>
      {index >= 0 ? <bdi dir="ltr">{index + 1} / {total}</bdi> : null}
      {step(before, previous, 'K', ChevronRight)}
      {step(after, next, 'J', ChevronLeft)}
    </div>
  );
}
