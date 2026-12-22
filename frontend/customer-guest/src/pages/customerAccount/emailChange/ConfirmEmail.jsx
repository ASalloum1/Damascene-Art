// The page behind the link sent to a customer's new email, /confirm-email#<token> (#385, ADR 0055),
// in the frame of the approved sign-in page (#250 B). It works signed out and in the account's own session.
import { useCallback } from 'react';
import { checkCustomerSession, notifyCustomerChange } from '../../../api/customerAuth.js';
import { Button } from '../../../components/Button.jsx';
import { useToast } from '../../../components/toastContext.js';
import { API_CONFIG } from '../../../config/api.config.js';
import { apiErrorMessage } from '../../../../../shared/apiErrorMessages.mjs';
import { useEmailedLink } from '../activation/useEmailedLink.js';
import { useAccountLanguage } from '../format.js';
import { useAddressToken } from '../useAddressToken.js';
import { AUTH_COPY } from '../login/authCopy.js';
import { AuthSplitFrame } from '../login/AuthSplitFrame.jsx';
import { CONFIRM_EMAIL_COPY } from './confirmEmailCopy.js';
import styles from '../login/authForm.module.css';

const ANSWERS = ['already_confirmed', 'link_expired', 'link_invalid', 'other_account', 'email_taken'];
// The account page is the way on, through sign-in when signed out.
const TO_ACCOUNT = new Set(['already_confirmed', 'link_expired', 'link_invalid', 'email_taken']);

export default function ConfirmEmail({ onNavigate, onLogout }) {
  const token = useAddressToken();
  return <Confirmation key={token} token={token} onNavigate={onNavigate} onLogout={onLogout} />;
}

function Confirmation({ token, onNavigate, onLogout }) {
  const { showToast } = useToast();
  const { lang } = useAccountLanguage();
  const copy = CONFIRM_EMAIL_COPY[lang];
  const onDone = useCallback(() => {
    showToast({ type: 'success', message: copy.confirmed, lang, duration: 8000 });
    // An account page open in this browser shows the new email.
    void checkCustomerSession();
    notifyCustomerChange();
    // Opens the account page when this browser is signed in.
    onNavigate('login', null, { replace: true });
  }, [copy.confirmed, lang, onNavigate, showToast]);
  const { state, failedStatus, headingRef, retry } = useEmailedLink({
    endpoint: API_CONFIG.ENDPOINTS.emailConfirmation, token, answers: ANSWERS, done: 'confirmed', onDone,
  });

  const line = state === 'failed' ? apiErrorMessage({ status: failedStatus }, { lang }) : copy[state].line;
  return (
    <AuthSplitFrame line={AUTH_COPY[lang].loginLine}>
      <header role="status">
        <h1 ref={headingRef} tabIndex={-1} className={styles.heading}>{copy[state].title}</h1>
        {line ? <p className={styles.lede}>{line}</p> : null}
      </header>
      {state === 'failed' ? (
        <Button variant="primary" full className={styles.submit} onClick={retry}>{copy.retry}</Button>
      ) : null}
      {state === 'other_account' ? (
        <Button variant="primary" full className={styles.submit} onClick={onLogout}>{copy.signOut}</Button>
      ) : null}
      {TO_ACCOUNT.has(state) ? (
        <Button variant="primary" full className={styles.submit} onClick={() => onNavigate('account')}>{copy.account}</Button>
      ) : null}
    </AuthSplitFrame>
  );
}
