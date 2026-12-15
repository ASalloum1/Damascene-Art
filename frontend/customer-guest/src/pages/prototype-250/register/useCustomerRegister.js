// Customer registration for the #250 variant B: variant A's logic (RegisterPage.jsx),
// returning error codes so each variant words them in Arabic or English. The rules match
// CustomerRegisterRequest: every field required, a valid email, a password of at least
// 8 characters that the confirmation repeats. The server's 422 errors come back per field.
import { useState } from 'react';
import { useApi } from '../../../context/apiContext.js';
import { customerFetch } from '../../../api/customerAuth.js';
import { API_CONFIG } from '../../../config/api.config.js';

export const REGISTER_FIELDS = ['first_name', 'last_name', 'email', 'phone', 'address', 'password', 'password_confirmation'];
const EMPTY = Object.fromEntries(REGISTER_FIELDS.map((field) => [field, '']));
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

// Laravel's English validation messages, by phrase, as codes the variants word.
const SERVER_CODES = [
  [/has already been taken/i, 'taken'],
  [/must be a valid email/i, 'email'],
  [/confirmation does not match/i, 'mismatch'],
  [/must be at least/i, 'short'],
  [/must not be greater than/i, 'tooLong'],
  [/is required/i, 'required'],
];

function serverFieldCodes(data) {
  const errors = data?.errors;
  if (!errors || typeof errors !== 'object') return {};
  return Object.fromEntries(Object.entries(errors).map(([field, messages]) => {
    const message = Array.isArray(messages) ? messages[0] ?? '' : String(messages);
    const match = SERVER_CODES.find(([pattern]) => pattern.test(message));
    // `password.confirmed` is reported on `password`; the confirmation field owns it here.
    const target = match?.[1] === 'mismatch' ? 'password_confirmation' : field;
    return [target, match ? match[1] : 'invalid'];
  }));
}

/** Field codes for `fields` (all by default): 'required' | 'email' | 'short' | 'mismatch'. */
function validate(values, fields = REGISTER_FIELDS) {
  const errors = {};
  for (const field of fields) {
    if (!values[field].trim()) errors[field] = 'required';
  }
  if (fields.includes('email') && !errors.email && !EMAIL_PATTERN.test(values.email.trim())) errors.email = 'email';
  if (fields.includes('password') && !errors.password && values.password.length < MIN_PASSWORD) errors.password = 'short';
  if (fields.includes('password_confirmation') && !errors.password_confirmation
    && values.password_confirmation !== values.password) errors.password_confirmation = 'mismatch';
  return errors;
}

/**
 * formError: { code: 'fields' | 'failed' | 'network' } | null. fieldErrors: { field: code }.
 * `onRegistered` runs after a 201 (variant A goes to sign-in).
 */
export function useCustomerRegister(onRegistered) {
  const { baseUrl, buildRequestInit } = useApi();
  const [values, setValues] = useState(EMPTY);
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

  /** Checks only `fields` (one step of a multi-step form); true when they pass. */
  const checkFields = (fields) => {
    const errors = validate(values, fields);
    setFieldErrors((prev) => {
      const next = { ...prev };
      fields.forEach((field) => delete next[field]);
      return { ...next, ...errors };
    });
    const ok = Object.keys(errors).length === 0;
    setFormError(ok ? null : { code: 'fields' });
    return ok;
  };

  /** Resolves to the server's field codes when it refused them, otherwise to null. */
  const submit = async (event) => {
    event?.preventDefault();
    setFormError(null);
    const errors = validate(values);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setFormError({ code: 'fields' });
      return errors;
    }

    setSubmitting(true);
    try {
      const firstName = values.first_name.trim();
      const lastName = values.last_name.trim();
      const response = await customerFetch(
        `${baseUrl}${API_CONFIG.ENDPOINTS.register}`,
        buildRequestInit({
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: JSON.stringify({
            name: `${firstName} ${lastName}`,
            first_name: firstName,
            last_name: lastName,
            phone: values.phone.trim(),
            email: values.email.trim(),
            password: values.password,
            password_confirmation: values.password_confirmation,
            address: values.address.trim(),
          }),
        }),
        { purpose: 'guest' },
      );
      const data = await response.json().catch(() => ({}));
      if (response.status === 422) {
        const codes = serverFieldCodes(data);
        setFieldErrors(codes);
        setFormError({ code: Object.keys(codes).length > 0 ? 'fields' : 'failed' });
        return codes;
      }
      if (!response.ok) {
        console.error(`useCustomerRegister.submit: register failed with HTTP ${response.status}`);
        setFormError({ code: 'failed' });
        return null;
      }
      onRegistered?.();
      return null;
    } catch (err) {
      console.error('useCustomerRegister.submit: register request failed', err?.message);
      setFormError({ code: 'network' });
      return null;
    } finally {
      setSubmitting(false);
    }
  };

  return { values, setField, fieldErrors, formError, submitting, checkFields, submit };
}
