// The rules of CustomerAccountRequest and CustomerRegisterRequest for the forms that sign a
// customer up or take a new password: every field required, a valid email, and a password of at
// least 8 characters that the confirmation repeats. Errors are codes, worded by registerFields.js.
import { useState } from 'react';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

/** The refused fields of a 422. The server's rule codes stay the same when its language changes. */
function serverFieldCodes(data, fields) {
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
function fieldCodes(values) {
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

/**
 * A form with these fields, in this order. Typing clears the field's error.
 *
 * `request(values)` sends them and `onSaved(values)` runs after a success. `onRefused(status)` returns
 * true for an answer that is no error of the form. `name` is the calling hook, for the log.
 */
export function useAccountForm(fields, { name, request, onSaved, onRefused }) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((field) => [field, ''])));
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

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

  /** Resolves to the codes of the refused fields, otherwise to null. */
  const submit = async (event) => {
    event.preventDefault();
    setFormError(null);
    const errors = fieldCodes(values);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setFormError({ code: 'fields' });
      return errors;
    }

    setSubmitting(true);
    try {
      const response = await request(values);
      if (response.status === 422) {
        const codes = serverFieldCodes(await response.json().catch(() => ({})), fields);
        setFieldErrors(codes);
        setFormError({ code: Object.keys(codes).length > 0 ? 'fields' : 'failed' });
        return codes;
      }
      if (response.ok) await onSaved(values);
      else if (!onRefused?.(response.status)) {
        console.error(`${name}.submit: the request failed with HTTP ${response.status}`);
        setFormError({ status: response.status });
      }
    } catch {
      console.error(`${name}.submit: the request got no answer`);
      setFormError({ status: 0 });
    } finally {
      setSubmitting(false);
    }
    return null;
  };

  return { values, setField, fieldErrors, formError, submitting, submit };
}
