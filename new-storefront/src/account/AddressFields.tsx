import { countryOptions } from '@shared/countries.mjs';
import { useLang } from '../lib/lang';
import { Field, Select } from '../parts/Field';
import { ADDRESS_WORDS, type AddressField, type AddressForm, type AddressTroubles } from './addresses';

type Props = { of: { form: AddressForm; troubles: AddressTroubles; change: (field: AddressField, value: string) => void }; id: string; disabled?: boolean };
const COUNTRY = 'country';

/** The four fields of a delivery address, on the addresses page and in the checkout. */
export function AddressFields({ of: { form, troubles, change }, id, disabled }: Props) {
  const { t, lang } = useLang();
  const error = (field: AddressField) => troubles[field] && (troubles[field] === 'refused' ? ADDRESS_WORDS.byField[field][lang === 'ar' ? 0 : 1] : t('هذا الحقل مطلوب', 'This field is required'));
  const own = (field: AddressField) => ({ id: `${id}-${field}`, name: field, value: form[field], error: error(field), disabled, required: true });
  return (
    <>
      <Select {...own(COUNTRY)} label={t('البلد', 'Country')} autoComplete="country" onChange={(event) => change(COUNTRY, event.target.value)}>
        <option value="" disabled>{t('اختر بلداً', 'Choose a country')}</option>
        {countryOptions(lang).map((one: { value: string; label: string }) => <option key={one.value} value={one.value}>{one.label}</option>)}
      </Select>
      <Field {...own('city')} label={t('المدينة', 'City')} autoComplete="address-level2" placeholder={t('دمشق', 'Damascus')} onChange={(event) => change('city', event.target.value)} />
      <Field {...own('street')} label={t('الشارع والبناء', 'Street and building')} autoComplete="address-line1" placeholder={t('شارع الحمراء، بناء 12', 'Al Hamra Street, Building 12')} onChange={(event) => change('street', event.target.value)} />
      <Field {...own('zip_code')} label={t('الرمز البريدي', 'Postal code')} autoComplete="postal-code" inputMode="numeric" dir="ltr" placeholder="10012" onChange={(event) => change('zip_code', event.target.value)} />
    </>
  );
}
