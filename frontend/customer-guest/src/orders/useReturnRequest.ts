import { focusFirstInvalid } from '@shared/focusFirstInvalid.mjs';
import { useEffect, useRef, useState, type RefObject, type SyntheticEvent } from 'react';
import { errorText } from '../lib/answer';
import { calendarDay } from '../lib/date';
import { useLang } from '../lib/lang';
import { useToast } from '../lib/toast';
import { askForReturn, productName, productPicture, windowEnded, type Order } from './orders';
import { RETURN, RETURN_ERRORS } from './words';

type Said = { chosen: boolean; reason: string; note: string };
const EMPTY: Said = { chosen: false, reason: '', note: '' };
export const RETURN_NOTE_MAX = 1000;

/** One unit that can be asked for. `number` is its place among the `of` units of the same product, from 1. */
export type ReturnUnit = Said & { id: string; name: string; picture: string | null; price: number; number: number; of: number; reasonMissing: boolean };
export type AskedReturn = { reference: string; open: boolean; text: string; units: { id: number; name: string | null; label: string | null; status: string; text: string }[] };

export type ReturnRequesting = {
  /** The request that was sent last, open or closed. */
  asked: AskedReturn | null;
  /** The customer may ask now: delivered inside Syria, the days are not over, and no request is open. */
  offered: boolean;
  /** Said once the days are over. */
  ended: string | null;
  /** The last day a request is possible, in words, while it still is. */
  lastDay: string | null;
  /** The form. Closing it keeps what was chosen and typed until the page is left; sending empties it. The buttons that open and close it may go away with a press: the focus goes to `first`, and back to `place`. */
  open: boolean; start: () => void; close: () => void;
  units: ReturnUnit[]; change: (id: string, part: Partial<Said>) => void;
  /** After a first try to send: nothing is chosen. */
  noneChosen: boolean;
  /** Why it was not sent, beside the button until the next try. */
  failure: string | null;
  /** While it is sent, nothing in the form may be changed and it may not be closed. */
  busy: boolean; send: (event: SyntheticEvent) => Promise<void>;
  /** On the <form>. A missing reason is found there by `aria-invalid`. */
  form: RefObject<HTMLFormElement | null>;
  /** On the control that chooses the first unit: it takes the focus when the form opens, and when nothing is chosen. */
  first: RefObject<HTMLInputElement | null>;
  /** On what stays when the form goes away, with `tabIndex={-1}`: it takes the focus after sending or closing. */
  place: RefObject<HTMLElement | null>;
};

/** Asks a branch to look at delivered products (#297). A returned order shows only what was asked. */
export function useReturnRequest(order: Order): ReturnRequesting {
  const { lang } = useLang();
  const words = RETURN[lang], say = useToast();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [over, setOver] = useState(0);
  const [checked, setChecked] = useState(false); // after the first try, what is missing is marked
  const [failure, setFailure] = useState<string | null>(null);
  const [said, setSaid] = useState<Record<string, Said>>({});
  const form = useRef<HTMLFormElement>(null), first = useRef<HTMLInputElement>(null), place = useRef<HTMLElement>(null);
  const request = order.return_request, until = order.status === 'completed' ? order.return_window : null;

  // A unit that a branch accepted back is not offered again (#297).
  const units = order.product_carts.flatMap((line) => Array.from({ length: line.count }, (_, at) => at + 1).filter((number) => !line.returned_ordinals?.includes(number)).map((number) => {
    const id = `${line.id}:${number}`, own = said[id] ?? EMPTY;
    return { ...own, id, line: line.id, name: productName(line, lang), picture: productPicture(line), price: line.sum_price / line.count, number, of: line.count, reasonMissing: checked && own.chosen && !own.reason };
  }));
  const chosen = units.filter((unit) => unit.chosen);
  const start = () => { setChecked(false); setFailure(null); setOpen(true); }, leave = () => { setOpen(false); setOver((times) => times + 1); }, close = () => { if (!busy) leave(); };
  // After the form has gone: while it stands over the page, nothing under it can take the focus.
  useEffect(() => { if (over) place.current?.focus(); }, [over]);
  useEffect(() => { if (open) first.current?.focus(); }, [open]);

  const send = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (busy) return;
    setChecked(true); setFailure(null);
    if (!chosen.length) { first.current?.focus(); return; }
    if (chosen.some((unit) => !unit.reason)) { focusFirstInvalid(form); return; }
    setBusy(true);
    try {
      const { reference_code: code } = await askForReturn(order.id, chosen.map(({ line, number, reason, note }) => ({ product_cart_id: line, unit_ordinal: number, reason, note: note.trim() || null })));
      setSaid({});
      leave();
      say({ kind: 'done', text: words.sent(code), lasts: 8000 });
    } catch (error) {
      console.error('ReturnRequest.send: the return request was not sent', { order: order.id });
      if (windowEnded(error)) leave(); // the page says `ended` in its place, and the focus goes there
      else setFailure(errorText(error, lang, RETURN_ERRORS));
    }
    setBusy(false);
  };

  return {
    asked: request ? {
      reference: request.reference_code, open: request.status === 'open', text: request.status === 'open' ? words.open : words.last,
      units: (request.items ?? []).map((item) => {
        const line = order.product_carts.find((one) => one.id === item.product_cart_id);
        const name = (line && productName(line, lang)) || item.product?.name || null;
        const label = line && line.count > 1 ? words.unit(item.unit_ordinal, line.count) : null;
        return { id: item.id, name, label, status: item.status, text: words.itemStatus[item.status] ?? words.itemStatus.pending };
      }),
    } : null,
    offered: request?.status !== 'open' && Boolean(until?.open),
    ended: until?.open === false && until.ends_on ? words.ended(calendarDay(until.ends_on, lang)) : null,
    lastDay: until?.open && until.ends_on ? calendarDay(until.ends_on, lang) : null,
    open, start, close, units, change: (id, part) => setSaid((now) => ({ ...now, [id]: { ...(now[id] ?? EMPTY), ...part } })),
    noneChosen: checked && !chosen.length, failure, busy, send, form, first, place,
  };
}
