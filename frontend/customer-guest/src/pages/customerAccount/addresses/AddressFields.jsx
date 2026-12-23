// The four address inputs both #250 address variants use; each variant lays them out.
// An error is 'required' or 'refused', worded here so that it follows the page's language.
import { InputField } from '../../../components/InputField.jsx';
import { countryOptions } from '../../../../../shared/countries.mjs';
import { ADDRESS_FIELDS, ADDRESS_FIELD_ERRORS } from './addressApi.js';

const AUTOCOMPLETE = { country: 'country', city: 'address-level2', street: 'address-line1', zip_code: 'postal-code' };

export function AddressFields({ values, errors, onChange, disabled, t, lang, idPrefix }) {
  return ADDRESS_FIELDS.map((field) => (
    <InputField
      key={field}
      id={`${idPrefix}-${field}`}
      label={t.fields[field]}
      name={field}
      autoComplete={AUTOCOMPLETE[field]}
      placeholder={t.placeholders[field]}
      select={field === 'country'}
      options={field === 'country' ? countryOptions(lang) : undefined}
      dir={field === 'country' ? undefined : field === 'zip_code' ? 'ltr' : 'auto'}
      inputMode={field === 'zip_code' ? 'numeric' : undefined}
      value={values[field]}
      onChange={(event) => onChange(field, event.target.value)}
      error={errors[field] === 'refused' ? ADDRESS_FIELD_ERRORS[field][lang] : errors[field] && t.required}
      disabled={disabled}
      required
    />
  ));
}
