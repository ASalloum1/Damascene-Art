import { Check } from 'lucide-react';
import { Link } from 'react-router';
import { RETURN } from '../orders/words';
import { RETURN_NOTE_MAX, type ReturnRequesting } from '../orders/useReturnRequest';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { Select, Words } from '../parts/Field';
import { Relief } from '../parts/Relief';
import { Trouble } from '../parts/Trouble';

/** What goes back is chosen on the pictures themselves: a product that leaves gives its colour back and leaves its carving. */
export function ReturnForm({ of, form, first }: { of: Omit<ReturnRequesting, 'form' | 'first' | 'place'>; form: ReturnRequesting['form']; first: ReturnRequesting['first'] }) {
  const { t, lang } = useLang();
  const { units, change, busy, noneChosen } = of;
  return (
    <form ref={form} className="mo-return" onSubmit={(event) => void of.send(event)} noValidate aria-labelledby="mo-return">
      <div className="mo-return-head">
        <h2 id="mo-return">{t('ماذا تريد أن تُرجع؟', 'What goes back?')}</h2>
        <p>{RETURN[lang].intro} <Link to="/branches">{t('فروعنا', 'Our branches')}</Link>{t('، ', ', ')}<Link to="/return-policy">{t('سياسة الإرجاع', 'return policy')}</Link></p>
      </div>
      {noneChosen && <p className="field-error" role="alert">{RETURN[lang].noneSelected}</p>}
      <fieldset disabled={busy}><legend className="sr">{t('منتجات الطلب', 'The products of the order')}</legend>
        <ul>{units.map((unit, i) => (
          <li key={unit.id} data-chosen={unit.chosen || undefined}>
            <label className="mo-unit">
              <input ref={i ? undefined : first} type="checkbox" checked={unit.chosen} aria-label={unit.of > 1 ? RETURN[lang].choose(unit.number, unit.name) : undefined} onChange={(event) => change(unit.id, { chosen: event.target.checked })} />
              <Relief src={unit.picture} shown={unit.chosen ? 0 : 1} words={unit.name}><span className="mo-unit-mark" aria-hidden="true"><Check /></span></Relief>
              <span><strong><bdi>{unit.name}</bdi></strong><small>{unit.of > 1 && <>{t(`${unit.number} من ${unit.of}`, `${unit.number} of ${unit.of}`)}{t('، ', ', ')}</>}<Money amount={unit.price} /></small></span>
            </label>
            {unit.chosen && (
              <div className="mo-unit-why" role="group" aria-label={unit.of > 1 ? RETURN[lang].unit(unit.number, unit.of) : undefined}>
                <Select label={t('السبب', 'Reason')} value={unit.reason} error={unit.reasonMissing && RETURN[lang].missingReason} onChange={(event) => change(unit.id, { reason: event.target.value })}>
                  <option value="">{RETURN[lang].chooseReason}</option>
                  {Object.entries(RETURN[lang].reasons).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                </Select>
                <Words label={t('ملاحظة', 'Note')} optional rows={2} most={RETURN_NOTE_MAX} value={unit.note} onChange={(event) => change(unit.id, { note: event.target.value })} />
              </div>
            )}
          </li>
        ))}</ul>
      </fieldset>
      <Trouble>{of.failure}</Trouble>
      <div className="mo-do"><button className="solid" aria-disabled={busy || undefined}>{busy ? t('جارٍ الإرسال…', 'Sending…') : t('أرسل طلب الإرجاع', 'Send the return request')}</button><button type="button" className="outline" onClick={of.close} disabled={busy}>{t('ليس الآن', 'Not now')}</button></div>
    </form>
  );
}
