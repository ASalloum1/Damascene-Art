// The button «الدخول عبر Google» (#390, ADR 0057): whether the site offers it, and the way to Google.
import { useEffect, useState } from 'react';
import { useApi } from '../../../context/apiContext.js';
import { API_CONFIG } from '../../../config/api.config.js';
import { useAccountLanguage } from '../format.js';
import { postToGoogleSignIn } from './googleRequest.js';
import { rememberPageBeforeGoogle } from './googleReturnAddress.js';
import { useSignInOptions } from './signInOptions.js';

// The problems of this first step that the customer reads by name. Any other one is only a failure.
const HAS_WORDS = new Set(['wrong_address', 'google_sign_in_off', 'rate_limited', 'network']);

/**
 * `error` is `{ code }`, a notice of googleCopy.js, or `{ code: 'wrong_address', url }` when the site is
 * open at another address than its own.
 */
export function useGoogleSignIn({ remember = false } = {}) {
  const { buildRequestInit } = useApi();
  const { lang } = useAccountLanguage();
  const available = useSignInOptions().google;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    // Back from Google's page, the browser can show this one as it was left: still busy.
    const onPageShow = (event) => { if (event.persisted) setBusy(false); };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  const start = async () => {
    // A site on the customer's own computer still answers without internet, and would send them to a page that cannot open.
    if (!navigator.onLine) {
      setError({ code: 'google_unavailable' });
      return;
    }
    setError(null);
    setBusy(true);
    const { data, problem, url } = await postToGoogleSignIn(API_CONFIG.ENDPOINTS.googleStart, { remember }, { buildRequestInit, lang });
    if (data?.url) {
      rememberPageBeforeGoogle();
      // Busy until the browser has left.
      window.location.assign(data.url);
      return;
    }
    setError({ code: HAS_WORDS.has(problem) ? problem : 'failed', url });
    setBusy(false);
  };

  return { available, busy, error, start };
}
