import { useEffect, useMemo, useRef } from 'react';
import { useDesk } from './deskContext.js';
import { Dialog } from './Desk.jsx';
import { contact, label, stateOf } from './labels.js';
import { dateTimeText } from '../staffDateTime.mjs';
import { focusWasLost } from '../focusWasLost.js';
import RecordNav from '../ui/RecordNav.jsx';
import useNeighbours from '../useNeighbours.js';
import './sheet.css';

/**
 * An opened order beside its list (#404): the list, its filter and its place stay under it. ‹ and ›, or the keys K and
 * J, go to the order before and after it without going back to the list.
 */
export default function OrderSheet({ row, rows, select, close, children }) {
  const { t, english } = useDesk();
  const place = useNeighbours(rows, row.id);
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

  // An action can take its own button away, such as «شحن الطلب» once the parcel is out. The order keeps the focus.
  useEffect(() => {
    if (focusWasLost()) document.querySelector('dialog.od-sheet[open]')?.focus();
  }, [row]);

  const state = stateOf(row);
  const { name, phone } = contact(row);
  const reach = row.shipping?.recipient_phone || phone;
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
          {/* Whose order it is stays in sight: an order of several products pushes the customer's part down. */}
          <p className="od-sheet-customer">
            <bdi>{name}</bdi>
            {reach ? <bdi dir="ltr">{reach}</bdi> : null}
          </p>
        </div>
      }
      headerEnd={
        <RecordNav place={place} total={rows.length} onSelect={select}
          previous={t('الطلب السابق', 'Previous order')} next={t('الطلب التالي', 'Next order')} />
      }
    >
      {children}
    </Dialog>
  );
}
