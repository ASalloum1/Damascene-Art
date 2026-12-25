import { useLang } from '../lib/lang';
import { Pieces } from '../my-orders/Pieces';
import { Field, Select } from '../parts/Field';
import { earliestDelivery, enterStays, FIELD_MAX } from '../requests/lines';
import { organizationTypes } from '../requests/names';
import type { Ordering } from '../requests/useCustomOrder';
import { REQUEST_COPY } from '../requests/words/request';
import '../styles/my-orders.css';

/** Who asks for many products and where they go: five things in one column, beside what was chosen. */
export function Organization({ order }: { order: Ordering }) {
  const { lang } = useLang();
  const { form, set, problem, busy, products } = order, words = REQUEST_COPY[lang];
  const typed = (field: 'orgName' | 'phone' | 'city' | 'date') => ({ value: form[field], onChange: (event: { target: { value: string } }) => set(field, event.target.value), error: problem(field), disabled: busy, onKeyDown: enterStays });
  return (
    <div className="wr-line wr-organization" data-alone="true">
      <div className="wr-fields">
        <Field label={words.orgName} placeholder={words.orgNamePlaceholder} autoComplete="organization" maxLength={FIELD_MAX.orgName} required {...typed('orgName')} />
        <Select label={words.orgType} value={form.orgType} onChange={(event) => set('orgType', event.target.value)} error={problem('orgType')} disabled={busy} required><option value="">{words.orgTypePlaceholder}</option>{organizationTypes.map((one) => <option key={one.value} value={one.value}>{one[lang]}</option>)}</Select>
        <Field label={words.phone} type="tel" autoComplete="tel" placeholder={words.phonePlaceholder} hint={words.phoneHint} maxLength={FIELD_MAX.phone} required {...typed('phone')} />
        <Field label={words.deliveryCity} placeholder={words.deliveryCityPlaceholder} autoComplete="address-level2" maxLength={FIELD_MAX.city} required {...typed('city')} />
        <Field label={words.deliveryDate} type="date" min={earliestDelivery()} hint={words.deliveryDateHint} optional {...typed('date')} />
      </div>
      <Pieces of={products.all.map((one) => ({ key: one.id, name: one.name ?? '', picture: one.product?.images[0] ?? null, wish: one.wish }))} share={0} />
    </div>
  );
}
