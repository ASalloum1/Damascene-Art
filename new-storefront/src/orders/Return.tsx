import { focusFirstInvalid } from '@shared/focusFirstInvalid.mjs';
import { RotateCcw } from 'lucide-react';
import { useRef, useState, type SyntheticEvent } from 'react';
import { errorText } from '../lib/answer';
import { calendarDay } from '../lib/date';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { useToast } from '../lib/toast';
import { Dialog } from '../parts/Dialog';
import { Select, Words } from '../parts/Field';
import { askForReturn, productName, windowEnded, type Order } from './orders';
import { RETURN, RETURN_ERRORS } from './words';

type Unit = { chosen: boolean; reason: string; note: string };
const EMPTY: Unit = { chosen: false, reason: '', note: '' };

/** Asks a branch to look at delivered products (#297). A returned order shows only what was asked. */
export function Return({ order }: { order: Order }) {
  const { lang } = useLang();
  const words = RETURN[lang], say = useToast();
  const [open, setOpen] = useState(false);
  // Kept here, so closing the dialog loses nothing.
  const [units, setUnits] = useState<Record<string, Unit>>({});
  const place = useRef<HTMLElement>(null);
  const request = order.return_request, asked = request?.status === 'open', until = order.status === 'completed' ? order.return_window : null;
  const done = (text: string, kind: 'done' | 'error') => { setOpen(false); say({ kind, text, lasts: 8000 }); requestAnimationFrame(() => place.current?.focus()); };
  return (
    <section className="return" ref={place} tabIndex={-1} aria-label={words.title}>
      {request && (
        <div className="panel" role="status">
          <p><strong>{asked ? words.open : words.last}</strong></p>
          <p>{words.reference} <bdi dir="ltr">{request.reference_code}</bdi></p>
          <ul>{request.items?.map((item) => <li key={item.id}><span><bdi>{item.product?.name}</bdi>{lang === 'ar' ? '، ' : ', '}{words.item(item.unit_ordinal)}</span> <span className="badge">{words.itemStatus[item.status] ?? words.itemStatus.pending}</span></li>)}</ul>
        </div>
      )}
      {until?.open === false && until.ends_on && <p>{words.ended(calendarDay(until.ends_on, lang))}</p>}
      {!asked && until?.open && <button className="outline" aria-haspopup="dialog" onClick={() => setOpen(true)}><RotateCcw aria-hidden /> {words.title}</button>}
      {open && <ReturnDialog order={order} units={units} setUnits={setUnits} onClose={() => setOpen(false)} onDone={done} />}
    </section>
  );
}

type DialogProps = { order: Order; units: Record<string, Unit>; setUnits: (change: (now: Record<string, Unit>) => Record<string, Unit>) => void; onClose: () => void; onDone: (text: string, kind: 'done' | 'error') => void };
function ReturnDialog({ order, units, setUnits, onClose, onDone }: DialogProps) {
  const { t, lang } = useLang();
  const words = RETURN[lang], say = useToast();
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false); // after the first try, what is missing is marked
  const form = useRef<HTMLFormElement>(null);
  // A unit that a branch accepted back is not offered again (#297).
  const rows = order.product_carts.flatMap((line) => Array.from({ length: line.count }, (_, at) => at + 1).filter((n) => !line.returned_ordinals?.includes(n)).map((n) => ({ key: `${line.id}:${n}`, line, n })));
  const chosen = rows.filter(({ key }) => units[key]?.chosen);
  const set = (key: string, part: Partial<Unit>) => setUnits((now) => ({ ...now, [key]: { ...(now[key] ?? EMPTY), ...part } }));

  const send = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (busy) return;
    setChecked(true);
    if (!chosen.length) { form.current?.querySelector<HTMLElement>('input')?.focus(); return; }
    if (chosen.some(({ key }) => !units[key].reason)) { focusFirstInvalid(form); return; }
    setBusy(true);
    try {
      const { reference_code: code } = await askForReturn(order.id, chosen.map(({ key, line, n }) => ({ product_cart_id: line.id, unit_ordinal: n, reason: units[key].reason, note: units[key].note.trim() || null })));
      setUnits(() => ({}));
      onDone(words.sent(code), 'done');
    } catch (error) {
      console.error('ReturnDialog.send: the return request was not sent', { order: order.id });
      const ended = windowEnded(error);
      if (ended) { onDone(words.ended(calendarDay(ended, lang)), 'error'); return; }
      say({ kind: 'error', text: errorText(error, lang, RETURN_ERRORS) });
      setBusy(false);
    }
  };

  return (
    <Dialog title={words.title} onClose={onClose} busy={busy} wide>
      <form ref={form} className="return-form" onSubmit={send} noValidate autoComplete="off">
        <p>{words.intro}</p>
        <fieldset disabled={busy}>
          <legend>{words.legend}</legend>
          {rows.map(({ key, line, n }) => {
            const unit = units[key] ?? EMPTY, name = productName(line, lang);
            return (
              <div key={key} className="return-unit" data-chosen={unit.chosen || undefined}>
                <label className="choice"><input type="checkbox" checked={unit.chosen} onChange={(event) => set(key, { chosen: event.target.checked })} aria-label={words.choose(n, name)} />
                  <span className="choice-words"><strong><bdi>{name}</bdi></strong><span>{words.unit(n, line.count)}</span></span><span className="choice-end"><Money amount={line.sum_price / line.count} /></span></label>
                {unit.chosen && (
                  <div className="two">
                    <Select label={t('سبب الطلب', 'Reason')} aria-label={words.reasonLabel(n)} value={unit.reason} onChange={(event) => set(key, { reason: event.target.value })} error={checked && !unit.reason && words.missingReason} required>
                      <option value="" disabled>{words.chooseReason}</option>
                      {Object.entries(words.reasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </Select>
                    <Words label={t('ملاحظة', 'Note')} optional aria-label={words.noteLabel(n)} rows={1} maxLength={1000} value={unit.note} onChange={(event) => set(key, { note: event.target.value })} />
                  </div>
                )}
              </div>
            );
          })}
        </fieldset>
        {checked && !chosen.length && <p className="trouble" role="alert">{words.noneSelected}</p>}
        <div className="dialog-do"><button className="solid" disabled={busy}>{busy ? words.sending : words.submit}</button></div>
      </form>
    </Dialog>
  );
}
