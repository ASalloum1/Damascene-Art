// The rules of CustomerAccountRequest and CustomerRegisterRequest for the forms that sign a
// customer up or take a new password: every field required, a valid email, and a password of at
// least 8 characters that the confirmation repeats. Errors are codes, worded by registerFields.js.
import { useState } from 'react';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

/** The refused fields of a 422. The server's rule codes stay the same when its language changes. */
export function serverFieldCodes(data, fields) {
  const errors = {};
  for (const [field, code] of Object.entries(data?.error_codes ?? {})) {
    if (!fields.includes(field)) continue;
    if (field === 'email' && code === 'invalid') errors.email = 'email';
    else if (code === 'too_long') errors[field] = field === 'email' ? 'emailTooLong' : 'tooLong';
    else if (code === 'too_short') errors[field] = 'short';
    else if (code === 'mismatch') errors.password_confirmation = 'mismatch';
    else errors[field] = code === 'required' ? code : 'invalid';
  }
  return errors;
}

/** The refused fields among those that `values` has. */
export function fieldCodes(values) {
  const errors = {};
  for (const [field, value] of Object.entries(values)) {
    if (!value.trim()) errors[field] = 'required';
  }
  if (values.email !== undefined && !errors.email && !EMAIL_PATTERN.test(values.email.trim())) errors.email = 'email';
  if (!errors.password && values.password.length < MIN_PASSWORD) errors.password = 'short';
  if (!errors.password_confirmation
    && values.password_confirmation !== values.password) errors.password_confirmation = 'mismatch';
  return errors;
}

/** Values and errors of a form with these fields, in this order. Typing clears the field's error. */
export function useAccountFields(fields) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((field) => [field, ''])));
  const [fieldErrors, setFieldErrors] = useState({});

  const setField = (field) => (event) => {
    const { value } = event.target;
    setValues((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  return { values, setField, fieldErrors, setFieldErrors };
}
