// Customer registration for the #250 variant B: variant A's logic (RegisterPage.jsx),
// returning error codes so each variant words them in Arabic or English. useAccountFields.js
// checks the fields; the server's 422 errors come back per field.
import { useState } from 'react';
import { useApi } from '../../../context/apiContext.js';
import { customerFetch } from '../../../api/customerAuth.js';
import { useAccountLanguage } from '../format.js';
import { API_CONFIG } from '../../../config/api.config.js';
import { fieldCodes, serverFieldCodes, useAccountFields } from './useAccountFields.js';

const REGISTER_FIELDS = ['first_name', 'last_name', 'email', 'phone', 'address', 'password', 'password_confirmation'];

/** `onRegistered` gets the address. The server answers the same for one that already has an account (#383). */
export function useCustomerRegister(onRegistered) {
  const { lang } = useAccountLanguage();
  const { baseUrl, buildRequestInit } = useApi();
  const { values, setField, fieldErrors, setFieldErrors } = useAccountFields(REGISTER_FIELDS);
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  /** Resolves to the server's field codes when it refused them, otherwise to null. */
  const submit = async (event) => {
    event?.preventDefault();
    setFormError(null);
    const errors = fieldCodes(values);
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
        const codes = serverFieldCodes(data, REGISTER_FIELDS);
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
