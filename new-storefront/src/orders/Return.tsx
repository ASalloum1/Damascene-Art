import { RotateCcw } from 'lucide-react';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { Dialog } from '../parts/Dialog';
import { Select, Words } from '../parts/Field';
import type { Order } from './orders';
import { RETURN_NOTE_MAX, useReturnRequest, type ReturnRequesting } from './useReturnRequest';
import { RETURN } from './words';

/** Asks a branch to look at delivered products. See useReturnRequest.ts. */
export function Return({ order }: { order: Order }) {
  const { lang } = useLang();
  const words = RETURN[lang], request = useReturnRequest(order), { asked, place } = request;
  return (
    <section className="return" ref={place} tabIndex={-1} aria-label={words.title}>
      {asked && (
        <div className="panel" role="status">
          <p><strong>{asked.text}</strong></p>
          <p>{words.reference} <bdi dir="ltr">{asked.reference}</bdi></p>
          <ul>{asked.units.map((unit) => <li key={unit.id}><span><bdi>{unit.name}</bdi>{lang === 'ar' ? '، ' : ', '}{words.item(unit.number)}</span> <span className="badge">{unit.text}</span></li>)}</ul>
        </div>
      )}
      {request.ended && <p>{request.ended}</p>}
      {request.offered && <button className="outline" aria-haspopup="dialog" onClick={request.start}><RotateCcw aria-hidden /> {words.title}</button>}
      {request.open && <ReturnDialog {...request} />}
    </section>
  );
}

function ReturnDialog({ units, change, noneChosen, busy, send, close, form, first }: ReturnRequesting) {
  const { lang } = useLang();
  const words = RETURN[lang];
  return (
    <Dialog title={words.title} onClose={close} busy={busy} wide>
      <form ref={form} className="return-form" onSubmit={send} noValidate autoComplete="off">
        <p>{words.intro}</p>
        <fieldset disabled={busy}>
          <legend>{words.how}</legend>
          {units.map((unit, at) => (
            <div key={unit.id} className="return-unit" data-chosen={unit.chosen || undefined}>
              <label className="choice"><input ref={at === 0 ? first : undefined} type="checkbox" checked={unit.chosen} onChange={(event) => change(unit.id, { chosen: event.target.checked })} aria-label={words.choose(unit.number, unit.name)} />
                <span className="choice-words"><strong><bdi>{unit.name}</bdi></strong><span>{words.unit(unit.number, unit.of)}</span></span><span className="choice-end"><Money amount={unit.price} /></span></label>
              {unit.chosen && (
                <div className="two">
                  <Select label={words.reason} aria-label={words.reasonLabel(unit.number)} value={unit.reason} onChange={(event) => change(unit.id, { reason: event.target.value })} error={unit.reasonMissing && words.missingReason} required>
                    <option value="" disabled>{words.chooseReason}</option>
                    {Object.entries(words.reasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </Select>
                  <Words label={words.note} optional aria-label={words.noteLabel(unit.number)} rows={1} maxLength={RETURN_NOTE_MAX} value={unit.note} onChange={(event) => change(unit.id, { note: event.target.value })} />
                </div>
              )}
            </div>
          ))}
        </fieldset>
        {noneChosen && <p className="trouble" role="alert">{words.noneSelected}</p>}
        <div className="dialog-do"><button className="solid" disabled={busy}>{busy ? words.sending : words.submit}</button></div>
      </form>
    </Dialog>
  );
}
