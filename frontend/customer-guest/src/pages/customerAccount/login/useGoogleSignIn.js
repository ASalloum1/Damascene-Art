// The button «الدخول عبر Google» (#390, ADR 0057): whether the site offers it, and the way to Google.
import { useEffect, useState } from 'react';
import { useApi } from '../../../context/apiContext.js';
import { customerFetch } from '../../../api/customerAuth.js';
import { API_CONFIG } from '../../../config/api.config.js';
import { useAccountLanguage } from '../format.js';
import { rememberPageBeforeGoogle } from './googleReturnAddress.js';
import { useSignInOptions } from './signInOptions.js';

const REFUSALS = new Set(['wrong_address', 'google_sign_in_off']);

/**
 * `error` is `{ code }`, a notice of googleCopy.js, or `{ code: 'wrong_address', url }` when the site is
 * open at another address than its own.
 */
export function useGoogleSignIn({ remember = false } = {}) {
  const { baseUrl, buildRequestInit } = useApi();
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
    setError(null);
    setBusy(true);
    try {
      const response = await customerFetch(
        `${baseUrl}${API_CONFIG.ENDPOINTS.googleStart}`,
        // Google's page opens in the language of this one.
        buildRequestInit({ method: 'POST', headers: { 'Accept-Language': lang }, body: JSON.stringify({ remember }) }),
        { purpose: 'guest' },
      );
      const body = await response.json().catch(() => ({}));
      if (response.ok && body.data?.url) {
        rememberPageBeforeGoogle();
        // Busy until the browser has left.
        window.location.assign(body.data.url);
        return;
      }
      console.error(`useGoogleSignIn.start: failed with HTTP ${response.status}`);
      setError({ code: response.status === 429 ? 'rate_limited' : REFUSALS.has(body.code) ? body.code : 'failed', url: body.url });
    } catch {
      console.error('useGoogleSignIn.start: failed without an answer');
      setError({ code: 'network' });
    }
    setBusy(false);
  };

  return { available, busy, error, start };
}
