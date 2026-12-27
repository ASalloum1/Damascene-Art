import { countryOptions } from '@shared/countries.mjs';
import type { Lang } from '../lib/lang';
import { ADDRESS_WORDS, isRequired, type AddressField, type AddressForm, type AddressTroubles } from './addresses';
import type { FieldProps } from './fields';
import { ADDRESS_FIELD_WORDS } from './words/addresses';

/** What `useAddressForm` gives. */
type Form = { form: AddressForm; troubles: AddressTroubles; change: (field: AddressField, value: string) => void };

const common = (field: AddressField, { form, troubles, change }: Form, lang: Lang, busy: boolean) => {
  const words = ADDRESS_FIELD_WORDS[lang], trouble = troubles[field];
  return {
    name: field, label: words.labels[field], error: trouble && (trouble === 'required' && isRequired(field) ? words.required[field] : ADDRESS_WORDS.byField[field][lang === 'ar' ? 0 : 1]),
    value: form[field], onChange: (event: { target: { value: string } }) => { if (!busy) change(field, event.target.value); }, required: isRequired(field),
  };
};

const KIND = {
  city: { autoComplete: 'address-level2' }, street: { autoComplete: 'address-line1' },
  // Letters too: a British or a Dutch code has them, and a keyboard of digits could not type it.
  zip_code: { autoComplete: 'postal-code', dir: 'ltr', optional: true },
} as const satisfies Record<Exclude<AddressField, 'country'>, Partial<FieldProps>>;

/** One typed field of a delivery address: `<Field {...addressField('city', address, lang)} />`. */
export const addressField = (field: Exclude<AddressField, 'country'>, address: Form, lang: Lang, busy = false): FieldProps =>
  ({ ...common(field, address, lang, busy), ...KIND[field], placeholder: ADDRESS_FIELD_WORDS[lang].examples[field], readOnly: busy });
/** The country, for a <select> of `countries(lang)`: `<Select {...countryField(address, lang)}>`. */
export const countryField = (address: Form, lang: Lang, busy = false) => ({ ...common('country', address, lang, busy), autoComplete: 'country' });
/** Every country the server knows, by name in the page's language. Before them: an empty, disabled <option> that says `ADDRESS_FIELD_WORDS[lang].chooseCountry`. */
export const countries = (lang: Lang): { value: string; label: string }[] => countryOptions(lang);
