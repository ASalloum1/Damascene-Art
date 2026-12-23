// «الدخول عبر Google» on the sign-in and register pages (#390).
// google-g.png is Google's own logo at half its size (https://developers.google.com/identity/branding-guidelines).
// Its colours never change, and it stands on white in both appearances.
import { Loader2 } from 'lucide-react';
import { useAccountLanguage } from '../format.js';
import googleG from './google-g.png';
import styles from './GoogleSignInButton.module.css';

const COPY = {
  ar: { or: 'أو', button: 'الدخول عبر Google' },
  en: { or: 'or', button: 'Continue with Google' },
};

/** After the form's own submit button (the owner's choice, 2026-12-23): «أو», then the button. */
export function GoogleSignInButton({ onClick, busy = false, disabled = false }) {
  const { lang } = useAccountLanguage();
  const copy = COPY[lang];
  return (
    <>
      <p className={styles.divider}>{copy.or}</p>
      <button type="button" className={styles.button} onClick={onClick} disabled={busy || disabled} aria-busy={busy}>
        <span className={styles.logo}>
          {busy
            ? <Loader2 size={18} strokeWidth={2} className={styles.spinner} aria-hidden="true" />
            : <img src={googleG} alt="" width="100" height="102" />}
        </span>
        {copy.button}
      </button>
    </>
  );
}
