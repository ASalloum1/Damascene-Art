import { CUSTOMIZATIONS, ORGANIZATION_TYPES } from '@shared/specialRequests/wholesaleFields.js';
import { toLatinDigits } from '@shared/toLatinDigits.mjs';
import { amountTyped } from '../lib/field';
import { useLang, type Lang } from '../lib/lang';
import { Field, Select, Words } from '../parts/Field';
import { earliestDelivery, TEXT_MAX, type RequestForm, type RequestKind, type Troubles } from './lines';
import { PhotoField } from './PhotoField';
import { REQUEST_COPY } from './words/request';
import { within } from './words/within';

type Option = { value: string; ar: string; en: string };
const labelIn = (list: Option[], value: string, lang: Lang) => list.find((one) => one.value === value)?.[lang] ?? value;
export const organizationName = (value: string, lang: Lang) => labelIn(ORGANIZATION_TYPES, value, lang);
export const customizationName = (value: string, lang: Lang) => labelIn(CUSTOMIZATIONS, value, lang);

type Props = { kind: RequestKind; form: RequestForm; troubles: Troubles; fromScene: boolean; onField: <F extends keyof RequestForm>(field: F, value: RequestForm[F]) => void };
/** The budget and the photo; a wholesale request also asks who it is for, and where and when it is needed. */
export function Details({ kind, form, troubles, fromScene, onField }: Props) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang], wholesale = kind === 'wholesale';
  const wrong = (field: string) => { const trouble = troubles[field]; return trouble && trouble !== 'lineWholesaleMin' ? words[trouble] : undefined; };
  const own = (field: 'orgName' | 'orgType' | 'phone' | 'city' | 'date' | 'budget') => ({ name: field, value: form[field], error: wrong(field) });
  const toggle = (value: string, on: boolean) => onField('customizations', on ? [...form.customizations, value] : form.customizations.filter((one) => one !== value));

  const budget = <Field {...own('budget')} label={words.budget} hint={words.budgetHint} placeholder={words.budgetPlaceholder} inputMode="decimal" autoComplete="off" required={!wholesale} optional={wholesale} onChange={(event) => onField('budget', amountTyped(event.target.value).slice(0, 8))} />;
  const photo = (
    <PhotoField label={words.photoLabel} ask={words.upload} chosen={form.photo && within(words.chosen, <bdi>{form.photo.name}</bdi>)} hint={words.uploadHint} note={fromScene && words.fromScene} remove={words.removePhoto}
      file={form.photo} error={wrong('photo')} onChange={(file) => onField('photo', file)} />
  );
  if (!wholesale) return <div className="rq-fields">{budget}{photo}</div>;
  return (
    <div className="rq-fields">
      <div className="two">
        <Field {...own('orgName')} label={words.orgName} placeholder={words.orgNamePlaceholder} autoComplete="organization" maxLength={120} required onChange={(event) => onField('orgName', event.target.value)} />
        <Select {...own('orgType')} label={words.orgType} required onChange={(event) => onField('orgType', event.target.value)}>
          <option value="" disabled>{words.orgTypePlaceholder}</option>
          {ORGANIZATION_TYPES.map((one: Option) => <option key={one.value} value={one.value}>{one[lang]}</option>)}
        </Select>
      </div>
      <div className="two">
        <Field {...own('phone')} type="tel" inputMode="tel" label={words.phone} hint={words.phoneHint} placeholder={words.phonePlaceholder} autoComplete="tel" maxLength={30} required onChange={(event) => onField('phone', toLatinDigits(event.target.value))} />
        <Field {...own('city')} label={words.deliveryCity} placeholder={words.deliveryCityPlaceholder} autoComplete="address-level2" maxLength={80} required onChange={(event) => onField('city', event.target.value)} />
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
        {CUSTOMIZATIONS.map((one: Option) => <label key={one.value} className="tick"><input type="checkbox" checked={form.customizations.includes(one.value)} onChange={(event) => toggle(one.value, event.target.checked)} /> <span>{one[lang]}</span></label>)}
        {form.customizations.includes('other') && <Words name="notes" className="rq-note" rows={1} label={words.customizationOtherNote} placeholder={words.customizationOtherPlaceholder} value={form.notes} maxLength={TEXT_MAX} most={form.notes.length > TEXT_MAX * 0.8 ? TEXT_MAX : undefined} error={wrong('notes')} required onChange={(event) => onField('notes', event.target.value)} />}
      </fieldset>
      {photo}
    </div>
  );
}
