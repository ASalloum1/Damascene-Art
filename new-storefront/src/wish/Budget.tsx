import { useId } from 'react';
import { useLang } from '../lib/lang';
import { Words } from '../parts/Field';
import { enterStays, FIELD_MAX } from '../requests/lines';
import { customizations } from '../requests/names';
import type { Ordering } from '../requests/useCustomOrder';
import { REQUEST_COPY } from '../requests/words/request';
import { Photo } from './Photo';

/** The sum as large as a sum deserves, and the photo. It gets smaller only when it has more digits. An organization may leave the sum out, and adds its notes. */
export function Budget({ order }: { order: Ordering }) {
  const { t, lang } = useLang();
  const { form, set, setCustomization, problem, busy, wholesale } = order, id = useId(), words = REQUEST_COPY[lang], error = problem('budget');
  return (
    <div className="wr-line" data-alone="true">
      <div className="wr-amount">
        <label htmlFor={id}>{words.budget}{wholesale && <small> {t('(اختياري)', '(optional)')}</small>}</label>
        <p className="field-hint" id={`${id}-hint`}>{t('اكتب مبلغاً تقريبياً بالدولار. نتفق معك على السعر النهائي قبل أن نبدأ.', 'Write an approximate amount in US dollars. We agree on the final price with you before we start.')}</p>
        <span className="wr-slab" dir="ltr" data-digits={Math.max(3, form.budget.length)}><b aria-hidden="true">$</b><input id={id} inputMode="decimal" autoComplete="off" disabled={busy} placeholder={t('اكتب المبلغ', 'Amount')} value={form.budget} onChange={(event) => set('budget', event.target.value)} onKeyDown={wholesale ? enterStays : undefined} aria-invalid={error ? true : undefined} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`} /></span>
        {error && <p className="field-error" id={`${id}-error`}>{error}</p>}
        {wholesale && form.budget && <fieldset className="wr-ticks" disabled={busy}><legend>{words.budgetBasisLabel}</legend>{(['total', 'unit'] as const).map((one) => <label key={one} className="tick"><input type="radio" name="basis" checked={form.basis === one} onChange={() => set('basis', one)} />{one === 'total' ? words.basisTotal : words.basisUnit}</label>)}</fieldset>}
        {wholesale && <fieldset className="wr-ticks" disabled={busy}><legend>{words.customizations} <small>{t('(اختياري)', '(optional)')}</small></legend>
          {customizations.map((one) => <label key={one.value} className="tick"><input type="checkbox" checked={form.customizations.includes(one.value)} onChange={(event) => setCustomization(one.value, event.target.checked)} />{one[lang]}</label>)}</fieldset>}
        {wholesale && form.customizations.includes('other') && <Words label={words.customizationOtherNote} placeholder={words.customizationOtherPlaceholder} value={form.notes} most={FIELD_MAX.notes} onChange={(event) => set('notes', event.target.value)} error={problem('notes')} disabled={busy} required />}
      </div>
      <div className="wr-from"><Photo order={order} /></div>
    </div>
  );
}
