// The new password behind an emailed link (#384). The link is over after an hour, once it was used,
// or when a newer one replaced it: the page asks when it opens, and the save can still find out.
import { useEffect, useState } from 'react';
import { useApi } from '../../../context/apiContext.js';
import { customerFetch } from '../../../api/customerAuth.js';
import { API_CONFIG } from '../../../config/api.config.js';
import { useAccountForm } from '../register/useAccountForm.js';

const FIELDS = ['password', 'password_confirmation'];

/** `onLinkOver` runs when a save finds the link over, not when the page opens with such a link. */
export function useNewPassword(token, { onSaved, onLinkOver }) {
  const { baseUrl, buildRequestInit } = useApi();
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

  const form = useAccountForm(FIELDS, {
    name: 'useNewPassword',
    request: (values) => customerFetch(
      `${baseUrl}${API_CONFIG.ENDPOINTS.passwordReset}`,
      buildRequestInit({ method: 'POST', body: JSON.stringify({ token, ...values }) }),
      { purpose: 'guest' },
    ),
    onSaved,
    onRefused: (status) => {
      if (status !== 410) return false;
      setLinkIsOver(true);
      onLinkOver();
      return true;
    },
  });

  return { ...form, linkIsOver };
}
