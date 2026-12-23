// «الدخول عبر Google» on the sign-in and register pages (#390).
// google-g.png is Google's own logo at half its size (https://developers.google.com/identity/branding-guidelines).
// Its colours never change, and it stands on white in both appearances.
import { Loader2 } from 'lucide-react';
import { useAccountLanguage } from '../format.js';
import googleG from './google-g.png';
import styles from './GoogleSignIn.module.css';

const COPY = {
  ar: { button: 'الدخول عبر Google', orEmail: 'أو بالبريد الإلكتروني', or: 'أو' },
  en: { button: 'Continue with Google', orEmail: 'or with your email', or: 'or' },
};

export function GoogleButton({ onClick, busy = false, className = '' }) {
  const { lang } = useAccountLanguage();
  return (
    <button type="button" className={`${styles.button} ${className}`} onClick={onClick} disabled={busy} aria-busy={busy}>
      <span className={styles.logo}>
        {busy
          ? <Loader2 size={18} strokeWidth={2} className={styles.spinner} aria-hidden="true" />
          : <img src={googleG} alt="" width="20" height="20.4" />}
      </span>
      {COPY[lang].button}
    </button>
  );
}

/** A line with a word in its middle, between the two ways in. */
export function OrDivider({ email = false }) {
  const { lang } = useAccountLanguage();
  return <p className={styles.divider}>{email ? COPY[lang].orEmail : COPY[lang].or}</p>;
}
