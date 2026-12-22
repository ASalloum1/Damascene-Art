// Customer registration for the #250 variant B: variant A's logic (RegisterPage.jsx),
// returning error codes so each variant words them in Arabic or English. The rules match
// CustomerRegisterRequest: every field required, a valid email, a password of at least
// 8 characters that the confirmation repeats. The server's 422 errors come back per field.
import { useState } from 'react';
import { useApi } from '../../../context/apiContext.js';
import { customerFetch } from '../../../api/customerAuth.js';
import { useAccountLanguage } from '../format.js';
import { API_CONFIG } from '../../../config/api.config.js';

export const REGISTER_FIELDS = ['first_name', 'last_name', 'email', 'phone', 'address', 'password', 'password_confirmation'];
const EMPTY = Object.fromEntries(REGISTER_FIELDS.map((field) => [field, '']));
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

// CustomerRegisterRequest supplies stable rule codes even when the server language changes.
function serverFieldCodes(data) {
  const errors = {};
  for (const [field, code] of Object.entries(data?.error_codes ?? {})) {
    if (!REGISTER_FIELDS.includes(field)) continue;
    if (field === 'email' && code === 'invalid') errors.email = 'email';
    else if (code === 'too_long') errors[field] = field === 'email' ? 'emailTooLong' : 'tooLong';
    else if (code === 'too_short') errors[field] = 'short';
    else if (code === 'mismatch') errors.password_confirmation = 'mismatch';
    else errors[field] = code === 'required' ? code : 'invalid';
  }
  return errors;
}

function validate(values) {
  const errors = {};
  for (const field of REGISTER_FIELDS) {
    if (!values[field].trim()) errors[field] = 'required';
  }
  if (!errors.email && !EMAIL_PATTERN.test(values.email.trim())) errors.email = 'email';
  if (!errors.password && values.password.length < MIN_PASSWORD) errors.password = 'short';
  if (!errors.password_confirmation
    && values.password_confirmation !== values.password) errors.password_confirmation = 'mismatch';
  return errors;
}

/** `onRegistered` gets the address. The server answers the same for one that already has an account (#383). */
export function useCustomerRegister(onRegistered) {
  const { lang } = useAccountLanguage();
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
          headers: { Accept: 'application/json', 'Accept-Language': lang },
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
        setFormError({ status: response.status });
        return null;
      }
      onRegistered?.(values.email.trim());
      return null;
    } catch {
      console.error('useCustomerRegister.submit: register request failed');
      setFormError({ code: 'network' });
      return null;
    } finally {
      setSubmitting(false);
    }
  };

  return { values, setField, fieldErrors, formError, submitting, submit };
}
