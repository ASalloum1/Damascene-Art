import { useLang } from '../lib/lang';
import { Field, Select, Words } from '../parts/Field';
import { earliestDelivery, enterStays, FIELD_MAX } from '../requests/lines';
import { customizations, organizationTypes } from '../requests/names';
import type { Ordering } from '../requests/useCustomOrder';
import { REQUEST_COPY } from '../requests/words/request';
import { Amount } from './Budget';
import { Photo } from './Photo';

/** Who asks for many products, where they go, and what the team should know. */
export function Organization({ order }: { order: Ordering }) {
  const { t, lang } = useLang();
  const { form, set, setCustomization, problem, busy } = order, words = REQUEST_COPY[lang];
  const typed = (field: 'orgName' | 'phone' | 'city' | 'date') => ({ value: form[field], onChange: (event: { target: { value: string } }) => set(field, event.target.value), error: problem(field), disabled: busy, onKeyDown: enterStays });
  return (
    <div className="wr-line wr-organization" data-alone="true">
      <div className="wr-fields">
        <Field label={words.orgName} placeholder={words.orgNamePlaceholder} autoComplete="organization" maxLength={FIELD_MAX.orgName} required {...typed('orgName')} />
        <Select label={words.orgType} value={form.orgType} onChange={(event) => set('orgType', event.target.value)} error={problem('orgType')} disabled={busy} required><option value="">{words.orgTypePlaceholder}</option>{organizationTypes.map((one) => <option key={one.value} value={one.value}>{one[lang]}</option>)}</Select>
        <Field label={words.phone} type="tel" autoComplete="tel" placeholder={words.phonePlaceholder} hint={words.phoneHint} maxLength={FIELD_MAX.phone} required {...typed('phone')} />
        <Field label={words.deliveryCity} placeholder={words.deliveryCityPlaceholder} autoComplete="address-level2" maxLength={FIELD_MAX.city} required {...typed('city')} />
        <Field label={words.deliveryDate} type="date" min={earliestDelivery()} hint={words.deliveryDateHint} optional {...typed('date')} />
        <fieldset className="wr-extras" disabled={busy}><legend>{words.customizations} <small>{t('(اختياري)', '(optional)')}</small></legend>
          {customizations.map((one) => <label key={one.value} className="tick"><input type="checkbox" checked={form.customizations.includes(one.value)} onChange={(event) => setCustomization(one.value, event.target.checked)} />{one[lang]}</label>)}</fieldset>
        {form.customizations.includes('other') && <Words className="wr-wide" label={words.customizationOtherNote} placeholder={words.customizationOtherPlaceholder} value={form.notes} most={FIELD_MAX.notes} onChange={(event) => set('notes', event.target.value)} error={problem('notes')} disabled={busy} required />}
      </div>
      <div className="wr-from">
        <Amount order={order} optional />
        <fieldset className="wr-basis" disabled={busy}><legend>{words.budgetBasisLabel}</legend>{(['total', 'unit'] as const).map((one) => <label key={one} className="tick"><input type="radio" name="basis" checked={form.basis === one} onChange={() => set('basis', one)} />{one === 'total' ? words.basisTotal : words.basisUnit}</label>)}</fieldset>
        <Photo order={order} />
      </div>
    </div>
  );
}
