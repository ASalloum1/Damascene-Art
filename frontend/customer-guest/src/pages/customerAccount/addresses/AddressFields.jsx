// The four address inputs both #250 address variants use; each variant lays them out.
import { InputField } from '../../../components/InputField.jsx';
import { ADDRESS_FIELDS } from './useAddresses.js';

const AUTOCOMPLETE = { country: 'country-name', city: 'address-level2', street: 'address-line1', zip_code: 'postal-code' };

export function AddressFields({ values, errors, onChange, disabled, t, idPrefix }) {
  return ADDRESS_FIELDS.map((field) => (
    <InputField
      key={field}
      id={`${idPrefix}-${field}`}
      label={t.fields[field]}
      name={field}
      autoComplete={AUTOCOMPLETE[field]}
      placeholder={t.placeholders[field]}
      dir={field === 'zip_code' ? 'ltr' : 'auto'}
      inputMode={field === 'zip_code' ? 'numeric' : undefined}
      value={values[field]}
      onChange={(event) => onChange(field, event.target.value)}
      error={errors[field] === 'required' ? t.required : errors[field]}
      disabled={disabled}
      required
    />
  ));
}
