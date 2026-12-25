import { useLang } from '../lib/lang';
import { Field, Select } from '../parts/Field';
import { addressField, countries, countryField } from './addressField';
import type { AddressField, AddressForm, AddressTroubles } from './addresses';
import { ADDRESS_FIELD_WORDS } from './words/addresses';

type Props = { of: { form: AddressForm; troubles: AddressTroubles; change: (field: AddressField, value: string) => void }; id: string; disabled?: boolean };

/** The four fields of a delivery address in the checkout. */
export function AddressFields({ of, id, disabled }: Props) {
  const { lang } = useLang();
  return (
    <>
      <Select {...countryField(of, lang)} id={`${id}-country`} disabled={disabled}>
        <option value="" disabled>{ADDRESS_FIELD_WORDS[lang].chooseCountry}</option>
        {countries(lang).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </Select>
      {(['city', 'street', 'zip_code'] as const).map((name) => <Field key={name} {...addressField(name, of, lang)} id={`${id}-${name}`} disabled={disabled} />)}
    </>
  );
}
