// The new password behind an emailed link (#384). The link is over after an hour, once it was used,
// or when a newer one replaced it: the page asks when it opens, and the save can still find out.
import { useEffect, useState } from 'react';
import { useApi } from '../../../context/apiContext.js';
import { customerFetch } from '../../../api/customerAuth.js';
import { API_CONFIG } from '../../../config/api.config.js';
import { fieldCodes, serverFieldCodes, useAccountFields } from '../register/useAccountFields.js';

const FIELDS = ['password', 'password_confirmation'];

/** `onLinkOver` runs when a save finds the link over, not when the page opens with such a link. */
export function useNewPassword(token, { onSaved, onLinkOver }) {
  const { baseUrl, buildRequestInit } = useApi();
  const { values, setField, fieldErrors, setFieldErrors } = useAccountFields(FIELDS);
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [linkIsOver, setLinkIsOver] = useState(!token);

  useEffect(() => {
    if (!token) return undefined;
    let shown = true;
    customerFetch(
      `${baseUrl}${API_CONFIG.ENDPOINTS.passwordResetCheck}`,
      buildRequestInit({ method: 'POST', body: JSON.stringify({ token }) }),
      { purpose: 'guest' },
    ).then((response) => {
      if (shown && response.status === 410) setLinkIsOver(true);
    }).catch(() => {
      // The form stays: saving asks again and reports the failure.
      console.error('useNewPassword: the check of the link got no answer');
    });
    return () => { shown = false; };
  }, [baseUrl, buildRequestInit, token]);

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
      const response = await customerFetch(
        `${baseUrl}${API_CONFIG.ENDPOINTS.passwordReset}`,
        buildRequestInit({ method: 'POST', body: JSON.stringify({ token, ...values }) }),
        { purpose: 'guest' },
      );
      if (response.status === 422) {
        const codes = serverFieldCodes(await response.json().catch(() => ({})), FIELDS);
        setFieldErrors(codes);
        setFormError({ code: Object.keys(codes).length > 0 ? 'fields' : 'failed' });
        return codes;
      }
      if (response.ok) await onSaved();
      else if (response.status === 410) {
        setLinkIsOver(true);
        onLinkOver();
      } else {
        console.error(`useNewPassword.submit: saving failed with HTTP ${response.status}`);
        setFormError({ status: response.status });
      }
    } catch {
      console.error('useNewPassword.submit: the request got no answer');
      setFormError({ code: 'network' });
    } finally {
      setSubmitting(false);
    }
    return null;
  };

  return { values, setField, fieldErrors, formError, submitting, linkIsOver, submit };
}
