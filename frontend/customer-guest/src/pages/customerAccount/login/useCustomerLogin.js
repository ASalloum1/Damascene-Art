// Customer sign-in for the #250 variant B: variant A's logic (LoginPage.jsx),
// returning error codes so each variant words them in Arabic or English.
// #91 §1: a wrong email or password is one generic 401; a staff account at the customer
// portal is 403 `wrong_portal` (the variant links to /staff/login); a disabled account
// is 403 `account_disabled`; the correct password of an account that is not activated is 403
// `not_activated` (#383), and `error.email` keeps its address for a new link. «تذكرني» is sent as `remember` (#91 §4).
import { useState } from 'react';
import { useApi } from '../../../context/apiContext.js';
import { checkCustomerSession, customerFetch } from '../../../api/customerAuth.js';
import { API_CONFIG } from '../../../config/api.config.js';

/** Error codes: 'empty' | 'invalid' | 'wrong_portal' | 'disabled' | 'not_activated' | 'failed' | 'network'. */
export function useCustomerLogin(onLoginSuccess) {
  const { baseUrl, buildRequestInit } = useApi();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [missing, setMissing] = useState({ email: false, password: false });

  // A repeated failure must still trigger a fresh live announcement.
  const reportError = (code) => setError({ code, email });

  const submit = async (event) => {
    event?.preventDefault();
    setError(null);
    const nextMissing = { email: !email.trim(), password: !password };
    setMissing(nextMissing);
    if (nextMissing.email || nextMissing.password) {
      reportError('empty');
      event.currentTarget.elements.namedItem(nextMissing.email ? 'email' : 'password').focus();
      return;
    }

    setSubmitting(true);
    try {
      const response = await customerFetch(
        `${baseUrl}${API_CONFIG.ENDPOINTS.login}`,
        buildRequestInit({ method: 'POST', body: JSON.stringify({ email, password, remember }) }),
        { purpose: 'guest' },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (data.code === 'already_authenticated') checkCustomerSession();
        reportError(data.code === 'wrong_portal' ? 'wrong_portal'
          : data.code === 'account_disabled' ? 'disabled'
          : data.code === 'not_activated' ? 'not_activated'
            : response.status === 401 ? 'invalid'
              : 'failed');
        return;
      }
      if (!data?.data?.user) throw new Error('Missing customer identity.');
      onLoginSuccess?.(data.data.user);
    } catch {
      console.error('useCustomerLogin.submit: sign-in request failed');
      reportError('network');
    } finally {
      setSubmitting(false);
    }
  };

  const changeEmail = (value) => {
    setEmail(value);
    if (missing.email) setMissing((prev) => ({ ...prev, email: false }));
  };
  const changePassword = (value) => {
    setPassword(value);
    if (missing.password) setMissing((prev) => ({ ...prev, password: false }));
  };

  return {
    email, setEmail: changeEmail, password, setPassword: changePassword,
    remember, setRemember, submitting, error, missing, submit,
  };
}
