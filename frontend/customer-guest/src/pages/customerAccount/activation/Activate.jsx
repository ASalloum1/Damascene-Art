// The page behind the emailed activation link, /activate#<token> (#383).
import { useCallback } from 'react';
import { Button } from '../../../components/Button.jsx';
import { useToast } from '../../../components/toastContext.js';
import { API_CONFIG } from '../../../config/api.config.js';
import { useAccountLanguage } from '../format.js';
import { ACTIVATION_COPY } from './activationCopy.js';
import { EmailedLinkPage } from './EmailedLinkPage.jsx';
import { NewLinkForm } from './NewLink.jsx';
import styles from '../login/authForm.module.css';

const ANSWERS = ['already_active', 'link_expired', 'link_invalid'];

export default function Activate({ onNavigate }) {
  const { showToast } = useToast();
  const { lang } = useAccountLanguage();
  const copy = ACTIVATION_COPY[lang].activate;
  const onDone = useCallback(({ signedIn }) => {
    // An account that waits for its link has no session: a signed-in visitor is in another account.
    showToast({ type: 'success', message: signedIn ? copy.activatedElsewhere : copy.activated, lang, duration: 8000 });
    onNavigate('login', null, { replace: true });
  }, [copy.activated, copy.activatedElsewhere, lang, onNavigate, showToast]);

  return (
    <EmailedLinkPage
      endpoint={API_CONFIG.ENDPOINTS.activation}
      copy={copy}
      answers={ANSWERS}
      done="activated"
      onDone={onDone}
      wayOn={{
        already_active: <Button variant="primary" full className={styles.submit} onClick={() => onNavigate('login')}>{copy.login}</Button>,
        link_expired: <NewLinkForm />,
        link_invalid: <NewLinkForm />,
      }}
    />
  );
}
