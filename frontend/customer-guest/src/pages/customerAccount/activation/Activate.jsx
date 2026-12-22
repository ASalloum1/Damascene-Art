// The page behind the emailed activation link, /activate#<token> (#383, ADR 0055). Loading the
// address changes nothing: the page itself sends the token, once. The part after # never reaches
// a server log or the Referer header.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/Button.jsx';
import { useToast } from '../../../components/toastContext.js';
import { useApi } from '../../../context/apiContext.js';
import { checkCustomerSession, customerFetch, customerSessionSnapshot } from '../../../api/customerAuth.js';
import { API_CONFIG } from '../../../config/api.config.js';
import { apiErrorMessage } from '../../../../../shared/apiErrorMessages.mjs';
import { useAccountLanguage } from '../format.js';
import { AUTH_COPY } from '../login/authCopy.js';
import { AuthSplitFrame } from '../login/AuthSplitFrame.jsx';
import { ACTIVATION_COPY } from './activationCopy.js';
import { NewLinkForm } from './NewLink.jsx';
import styles from '../login/authForm.module.css';

const tokenInAddress = () => window.location.hash.slice(1);

/** Whether a customer is signed in here, also when the page has just opened and is still checking. */
async function isSignedIn() {
  if (customerSessionSnapshot().status === 'checking') await checkCustomerSession();
  return Boolean(customerSessionSnapshot().user);
}

/** Resolves to the HTTP status, 0 without an answer, and the server's result or refusal code. */
async function requestActivation(baseUrl, buildRequestInit, token) {
  try {
    const response = await customerFetch(
      `${baseUrl}${API_CONFIG.ENDPOINTS.activation}`,
      buildRequestInit({ method: 'POST', body: JSON.stringify({ token }) }),
      { purpose: 'guest' },
    );
    const body = await response.json().catch(() => ({}));
    if (!response.ok && response.status !== 410) console.error(`requestActivation: activation failed with HTTP ${response.status}`);
    return { status: response.status, result: body?.data?.status ?? body?.code };
  } catch {
    console.error('requestActivation: activation request failed');
    return { status: 0 };
  }
}

export default function Activate({ onNavigate }) {
  const [token, setToken] = useState(tokenInAddress);
  // Another link opened in this tab changes only the part after #, and the page does not reload.
  useEffect(() => {
    const onHashChange = () => setToken(tokenInAddress());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  return <Activation key={token} token={token} onNavigate={onNavigate} />;
}

/** One link: 'working' until the server answers with 'already_active', 'link_expired' or 'link_invalid'. */
function Activation({ token, onNavigate }) {
  const { baseUrl, buildRequestInit } = useApi();
  const { showToast } = useToast();
  const { lang } = useAccountLanguage();
  const copy = ACTIVATION_COPY[lang].activate;
  const [state, setState] = useState(token ? 'working' : 'link_invalid');
  const [failedStatus, setFailedStatus] = useState(null);
  const heading = useRef(null);
  const sent = useRef(false);
  const shown = useRef(false);

  const send = useCallback(() => {
    void requestActivation(baseUrl, buildRequestInit, token).then(async ({ status, result }) => {
      // An account that waits for its link has no session: a signed-in visitor is in another account.
      const elsewhere = result === 'activated' && await isSignedIn();
      // The visitor went elsewhere meanwhile: leave them there.
      if (!shown.current) return;
      if (result === 'activated') {
        showToast({ type: 'success', message: elsewhere ? copy.activatedElsewhere : copy.activated, lang, duration: 8000 });
        onNavigate('login', null, { replace: true });
      } else if (['already_active', 'link_expired', 'link_invalid'].includes(result)) {
        setState(result);
      } else {
        setFailedStatus(status);
        setState('failed');
      }
    });
  }, [baseUrl, buildRequestInit, copy.activated, copy.activatedElsewhere, lang, onNavigate, showToast, token]);

  useEffect(() => {
    shown.current = true;
    // A second request for the same link would answer "already active" instead of the first one's result.
    if (token && !sent.current) {
      sent.current = true;
      send();
    }
    return () => { shown.current = false; };
  }, [send, token]);

  const retry = () => {
    // The pressed button disappears. The heading stays, and says how it went.
    heading.current.focus();
    setState('working');
    send();
  };

  const line = state === 'failed' ? apiErrorMessage({ status: failedStatus }, { lang }) : copy[state].line;
  return (
    <AuthSplitFrame line={AUTH_COPY[lang].loginLine}>
      <header role="status">
        <h1 ref={heading} tabIndex={-1} className={styles.heading}>{copy[state].title}</h1>
        {line ? <p className={styles.lede}>{line}</p> : null}
      </header>
      {state === 'already_active' ? (
        <Button variant="primary" full className={styles.submit} onClick={() => onNavigate('login')}>{copy.login}</Button>
      ) : null}
      {state === 'failed' ? (
        <Button variant="primary" full className={styles.submit} onClick={retry}>{copy.retry}</Button>
      ) : null}
      {state === 'link_expired' || state === 'link_invalid' ? <NewLinkForm /> : null}
    </AuthSplitFrame>
  );
}
