// InputField props for one register field, worded in the page language.
const FIELD_META = {
  first_name: { label: 'firstName', autoComplete: 'given-name', placeholder: 'firstName' },
  last_name: { label: 'lastName', autoComplete: 'family-name', placeholder: 'lastName' },
  email: { label: 'email', type: 'email', autoComplete: 'email', fixedPlaceholder: 'email@example.com' },
  phone: { label: 'phone', type: 'tel', autoComplete: 'tel', fixedPlaceholder: '0987654321' },
  address: { label: 'address', autoComplete: 'street-address', placeholder: 'address', hint: 'addressHint' },
  password: { label: 'password', type: 'password', autoComplete: 'new-password', hint: 'passwordHint' },
  password_confirmation: { label: 'confirm', type: 'password', autoComplete: 'new-password' },
};

export function registerFieldProps(form, copy, field) {
  const meta = FIELD_META[field];
  const code = form.fieldErrors[field];
  return {
    name: field,
    label: copy[meta.label],
    type: meta.type ?? 'text',
    autoComplete: meta.autoComplete,
    placeholder: meta.fixedPlaceholder ?? (meta.placeholder ? copy.placeholders[meta.placeholder] : undefined),
    hint: meta.hint ? copy[meta.hint] : undefined,
    value: form.values[field],
    onChange: form.setField(field),
    error: code ? copy.field[code] ?? copy.field.invalid : undefined,
    disabled: form.submitting,
    required: true,
  };
}

/** Prioritize missing values, then the first other error in form order. */
export function focusFirstInvalid(formElement, errors) {
  requestAnimationFrame(() => {
    const fields = Array.from(formElement.elements);
    const missing = fields.find((field) => errors[field.name] === 'required');
    (missing ?? fields.find((field) => errors[field.name]))?.focus();
  });
}
