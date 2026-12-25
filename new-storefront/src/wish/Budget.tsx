import { useId } from 'react';
import { useLang } from '../lib/lang';
import { enterStays } from '../requests/lines';
import type { Ordering } from '../requests/useCustomOrder';
import { REQUEST_COPY } from '../requests/words/request';
import { Photo } from './Photo';

/** An amount as large as a sum deserves. It gets smaller only when it has more digits. */
export function Amount({ order: { form, set, problem, busy }, optional = false }: { order: Pick<Ordering, 'form' | 'set' | 'problem' | 'busy'>; optional?: boolean }) {
  const { t, lang } = useLang();
  const id = useId(), words = REQUEST_COPY[lang], error = problem('budget');
  return (
    <div className="wr-amount">
      <label htmlFor={id}>{words.budget}{optional && <small> {t('(اختياري)', '(optional)')}</small>}</label>
      <span className="wr-slab" dir="ltr" data-digits={Math.max(3, form.budget.length)}><b aria-hidden="true">$</b><input id={id} inputMode="decimal" autoComplete="off" disabled={busy} placeholder="500" value={form.budget} onChange={(event) => set('budget', event.target.value)} onKeyDown={optional ? enterStays : undefined} aria-invalid={error ? true : undefined} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`} /></span>
      <p className="field-hint" id={`${id}-hint`}>{t('مبلغ تقريبي بالدولار. نتفق معك على السعر النهائي قبل أن نبدأ.', 'An approximate amount in US dollars. We agree on the final price with you before we start.')}</p>
      {error && <p className="field-error" id={`${id}-error`}>{error}</p>}
    </div>
  );
}

export const Budget = ({ order }: { order: Ordering }) => <div className="wr-line" data-alone="true"><Amount order={order} /><div className="wr-from"><Photo order={order} /></div></div>;
