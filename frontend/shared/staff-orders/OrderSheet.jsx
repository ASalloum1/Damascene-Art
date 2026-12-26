import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useDesk } from './deskContext.js';
import { Dialog } from './Desk.jsx';
import { label, shownState } from './labels.js';
import { dateTimeText } from '../staffDateTime.mjs';
import './sheet.css';

const TYPING = 'input, textarea, select, [contenteditable]';

/**
 * An opened order beside its list (#404): the list, its filter and its place stay under it. ‹ and ›, or the keys K and
 * J, go to the order before and after it without going back to the list.
 */
export default function OrderSheet({ row, rows, select, close, children }) {
  const { t, english, query } = useDesk();
  const nav = useRef(null);
  const found = rows.findIndex((item) => item.id === row.id);
  // An order that was just shipped leaves the filter «ready»: its place in the list stays, and the next one has moved into it.
  const [place, setPlace] = useState(found);
  if (found >= 0 && found !== place) setPlace(found);
  const before = found >= 0 ? rows[found - 1] : rows[place - 1];
  const after = found >= 0 ? rows[found + 1] : rows[Math.max(place, 0)];
  const number = row.order_number;
  const shown = useRef(number);
  // The row of the order that is open now, found when it is asked for: the list may have been drawn again since.
  const back = useMemo(() => ({
    get current() {
      return document.querySelector(`[data-order="${CSS.escape(shown.current)}"]`);
    },
  }), []);

  useEffect(() => {
    shown.current = number;
    back.current?.scrollIntoView({ block: 'nearest' });
  }, [back, number]);

  useEffect(() => {
    function onKey(event) {
      const step = { KeyK: before, KeyJ: after }[event.code];
      if (!step || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (event.target.closest?.(TYPING)) return;
      // Only while the order itself is on top, not a question or a photo above it.
      if ([...document.querySelectorAll('dialog[open]')].at(-1) !== nav.current?.closest('dialog')) return;
      event.preventDefault();
      select(step);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [before, after, select]);

  const state = shownState(row, query.status);
  // aria-disabled keeps the focus on the button at the ends of the list; `disabled` would throw it off.
  const step = (to, name, key, Icon) => (
    <button type="button" className="od-sheet-step" aria-label={name} title={`${name} (${key})`} aria-disabled={!to} onClick={() => to && select(to)}>
      <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
  return (
    <Dialog
      sheet
      returnFocus={back}
      close={close}
      label={`${t('الطلب', 'Order')} ${number}`}
      title={
        <div className="od-sheet-title">
          <h2><bdi dir="ltr">{number}</bdi></h2>
          <p>
            <span className="od-status" data-status={state}>{label(t, state)}</span>
            <time dateTime={row.date ?? row.placed_at}>{dateTimeText(row.date ?? row.placed_at, english)}</time>
          </p>
        </div>
      }
      headerEnd={
        <div className="od-sheet-nav" ref={nav}>
          {found >= 0 ? <bdi dir="ltr">{found + 1} / {rows.length}</bdi> : null}
          {step(before, t('الطلب السابق', 'Previous order'), 'K', ChevronRight)}
          {step(after, t('الطلب التالي', 'Next order'), 'J', ChevronLeft)}
        </div>
      }
    >
      {children}
    </Dialog>
  );
}
