// The page behind the emailed activation link, /activate#<token> (#383, ADR 0055).
import { useCallback } from 'react';
import { Button } from '../../../components/Button.jsx';
import { useToast } from '../../../components/toastContext.js';
import { API_CONFIG } from '../../../config/api.config.js';
import { apiErrorMessage } from '../../../../../shared/apiErrorMessages.mjs';
import { useAccountLanguage } from '../format.js';
import { useAddressToken } from '../useAddressToken.js';
import { AUTH_COPY } from '../login/authCopy.js';
import { AuthSplitFrame } from '../login/AuthSplitFrame.jsx';
import { ACTIVATION_COPY } from './activationCopy.js';
import { useEmailedLink } from './useEmailedLink.js';
import { NewLinkForm } from './NewLink.jsx';
import styles from '../login/authForm.module.css';

const ANSWERS = ['already_active', 'link_expired', 'link_invalid'];

export default function Activate({ onNavigate }) {
  const token = useAddressToken();
  return <Activation key={token} token={token} onNavigate={onNavigate} />;
}

function Activation({ token, onNavigate }) {
  const { showToast } = useToast();
  const { lang } = useAccountLanguage();
  const copy = ACTIVATION_COPY[lang].activate;
  const onDone = useCallback(() => {
    showToast({ type: 'success', message: copy.activated, lang, duration: 8000 });
    onNavigate('login', null, { replace: true });
  }, [copy.activated, lang, onNavigate, showToast]);
  const { state, failedStatus, retry } = useEmailedLink({
    endpoint: API_CONFIG.ENDPOINTS.activation, token, answers: ANSWERS, done: 'activated', onDone,
  });

  const line = state === 'failed' ? apiErrorMessage({ status: failedStatus }, { lang }) : copy[state].line;
  return (
    <AuthSplitFrame line={AUTH_COPY[lang].loginLine}>
      <header role="status">
        <h1 className={styles.heading}>{copy[state].title}</h1>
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
