// The page behind the link sent to a customer's new email, /confirm-email#<token> (#385). It works
// signed out and in the account's own session.
import { useCallback } from 'react';
import { checkCustomerSession, notifyCustomerChange } from '../../../api/customerAuth.js';
import { Button } from '../../../components/Button.jsx';
import { useToast } from '../../../components/toastContext.js';
import { API_CONFIG } from '../../../config/api.config.js';
import { EmailedLinkPage } from '../activation/EmailedLinkPage.jsx';
import { useAccountLanguage } from '../format.js';
import { CONFIRM_EMAIL_COPY } from './confirmEmailCopy.js';
import styles from '../login/authForm.module.css';

const ANSWERS = ['already_confirmed', 'link_expired', 'link_invalid', 'other_account', 'email_taken'];

export default function ConfirmEmail({ onNavigate, onLogout }) {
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

  // Through sign-in when signed out.
  const toAccount = <Button variant="primary" full className={styles.submit} onClick={() => onNavigate('account')}>{copy.account}</Button>;
  return (
    <EmailedLinkPage
      endpoint={API_CONFIG.ENDPOINTS.emailConfirmation}
      copy={copy}
      answers={ANSWERS}
      done="confirmed"
      onDone={onDone}
      wayOn={{
        already_confirmed: toAccount,
        link_expired: toAccount,
        link_invalid: toAccount,
        email_taken: toAccount,
        other_account: <Button variant="primary" full className={styles.submit} onClick={onLogout}>{copy.signOut}</Button>,
      }}
    />
  );
}
