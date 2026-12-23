// What the server offers besides the email with its password: `{ google }`. Asked once per visit.
import { useEffect, useState } from 'react';
import { customerFetch } from '../../../api/customerAuth.js';
import { API_CONFIG } from '../../../config/api.config.js';

const NONE = { google: false };
let known = null;
let pending = null;

/** App.jsx asks early, beside the session check, so that the button is there when the page first shows. */
export function loadSignInOptions() {
  pending ??= customerFetch(`${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.signInOptions}`, {}, { purpose: 'guest' })
    .then(async (response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      known = { google: (await response.json()).data?.google === true };
      return known;
    })
    .catch((error) => {
      console.error('loadSignInOptions: request failed', error);
      // The next sign-in page asks again.
      pending = null;
      return NONE;
    });
  return pending;
}

export function useSignInOptions() {
  const [options, setOptions] = useState(known ?? NONE);
  useEffect(() => {
    let shown = true;
    void loadSignInOptions().then((loaded) => { if (shown) setOptions(loaded); });
    return () => { shown = false; };
  }, []);
  return options;
}
