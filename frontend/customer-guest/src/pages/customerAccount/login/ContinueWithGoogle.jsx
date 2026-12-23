// «الدخول عبر Google» at work on the sign-in and register pages (#390). Nothing shows until the server
// says that Google sign-in is set up.
import { useAccountLanguage } from '../format.js';
import { AuthNotice } from './AuthNotice.jsx';
import { GoogleSignInButton } from './GoogleSignInButton.jsx';
import { GOOGLE_COPY } from './googleCopy.js';
import { useGoogleSignIn } from './useGoogleSignIn.js';
import styles from './authForm.module.css';

/** `remember` is «تذكرني» of the sign-in form. `disabled` while the form around it is being sent. */
export function ContinueWithGoogle({ remember, disabled }) {
  const { lang } = useAccountLanguage();
  const copy = GOOGLE_COPY[lang];
  const { available, busy, error, start } = useGoogleSignIn({ remember });
  if (!available) return null;

  const wrongAddress = error?.code === 'wrong_address';
  return (
    <>
      <AuthNotice lang={lang} error={wrongAddress ? null : error} errors={copy.notices} />
      <GoogleSignInButton onClick={start} busy={busy} disabled={disabled} />
      {/* Here and not in a toast, which holds no link (ADR 0034). */}
      {wrongAddress ? (
        <p role="alert" className={styles.lede}>
          {copy.wrongAddress}{' '}
          <a className={styles.linkButton} href={error.url}>{copy.rightAddress}</a>
        </p>
      ) : null}
    </>
  );
}
