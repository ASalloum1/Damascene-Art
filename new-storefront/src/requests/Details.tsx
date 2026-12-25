import { useLang } from '../lib/lang';
import { Field, Select, Words } from '../parts/Field';
import { earliestDelivery, FIELD_MAX, nearlyFull, type RequestForm, type RequestKind } from './lines';
import { customizations, organizationTypes } from './names';
import { PhotoField } from './PhotoField';
import type { CustomOrdering } from './useCustomOrder';
import { REQUEST_COPY } from './words/request';
import { within } from './words/within';

type Props = Pick<CustomOrdering, 'problem'> & { kind: RequestKind; form: RequestForm; fromScene: boolean; onField: CustomOrdering['set']; onCustomization: CustomOrdering['setCustomization'] };
/** The budget and the photo; a wholesale request also asks who it is for, and where and when it is needed. */
export function Details({ kind, form, problem, fromScene, onField, onCustomization }: Props) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang], wholesale = kind === 'wholesale';
  const own = (field: 'orgName' | 'orgType' | 'phone' | 'city' | 'date' | 'budget') => ({ name: field, value: form[field], error: problem(field) });

  const budget = <Field {...own('budget')} label={words.budget} hint={words.budgetHint} placeholder={words.budgetPlaceholder} inputMode="decimal" autoComplete="off" required={!wholesale} optional={wholesale} onChange={(event) => onField('budget', event.target.value)} />;
  const photo = (
    <PhotoField label={words.photoLabel} ask={words.upload} chosen={form.photo && within(words.chosen, <bdi>{form.photo.name}</bdi>)} hint={words.uploadHint} note={fromScene && words.fromScene} remove={words.removePhoto}
      file={form.photo} error={problem('photo')} onChange={(file) => onField('photo', file)} />
  );
  if (!wholesale) return <div className="rq-fields">{budget}{photo}</div>;
  return (
    <div className="rq-fields">
      <div className="two">
        <Field {...own('orgName')} label={words.orgName} placeholder={words.orgNamePlaceholder} autoComplete="organization" maxLength={FIELD_MAX.orgName} required onChange={(event) => onField('orgName', event.target.value)} />
        <Select {...own('orgType')} label={words.orgType} required onChange={(event) => onField('orgType', event.target.value)}>
          <option value="" disabled>{words.orgTypePlaceholder}</option>
          {organizationTypes.map((one) => <option key={one.value} value={one.value}>{one[lang]}</option>)}
        </Select>
      </div>
      <div className="two">
        <Field {...own('phone')} type="tel" inputMode="tel" label={words.phone} hint={words.phoneHint} placeholder={words.phonePlaceholder} autoComplete="tel" maxLength={FIELD_MAX.phone} required onChange={(event) => onField('phone', event.target.value)} />
        <Field {...own('city')} label={words.deliveryCity} placeholder={words.deliveryCityPlaceholder} autoComplete="address-level2" maxLength={FIELD_MAX.city} required onChange={(event) => onField('city', event.target.value)} />
      </div>
      <div className="two">
        <Field {...own('date')} type="date" dir={undefined} min={earliestDelivery()} label={words.deliveryDate} hint={words.deliveryDateHint} optional onChange={(event) => onField('date', event.target.value)} />
        <div className="rq-budget">
          {budget}
          <fieldset className="rq-either">
            <legend>{words.budgetBasisLabel}</legend>
            {([['total', words.basisTotal], ['unit', words.basisUnit]] as const).map(([value, text]) => <label key={value} className="tick"><input type="radio" name="budget-basis" value={value} checked={form.basis === value} onChange={() => onField('basis', value)} /> <span>{text}</span></label>)}
          </fieldset>
        </div>
      </div>
      <fieldset className="rq-extras">
        <legend>{words.customizations}</legend>
        {customizations.map((one) => <label key={one.value} className="tick"><input type="checkbox" checked={form.customizations.includes(one.value)} onChange={(event) => onCustomization(one.value, event.target.checked)} /> <span>{one[lang]}</span></label>)}
        {form.customizations.includes('other') && <Words name="notes" className="rq-note" rows={1} label={words.customizationOtherNote} placeholder={words.customizationOtherPlaceholder} value={form.notes} maxLength={FIELD_MAX.notes} most={nearlyFull(form.notes) ? FIELD_MAX.notes : undefined} error={problem('notes')} required onChange={(event) => onField('notes', event.target.value)} />}
      </fieldset>
      {photo}
    </div>
  );
}
