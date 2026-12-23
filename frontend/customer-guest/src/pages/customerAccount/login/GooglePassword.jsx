// The password of the account that already has the address, once, before Google opens it (#391, ADR 0057).
// The field, the button and the links are those of the approved sign-in page (#250 B, LoginForm.jsx).
import { useRef, useState } from 'react';
import { Button } from '../../../components/Button.jsx';
import { InputField } from '../../../components/InputField.jsx';
import { useKeptFocus } from '../../../hooks/useKeptFocus.js';
import { useAccountLanguage } from '../format.js';
import { AUTH_COPY } from './authCopy.js';
import { AuthNotice } from './AuthNotice.jsx';
import { GOOGLE_COPY } from './googleCopy.js';
import styles from './authForm.module.css';

// After these the same password form can be sent again. Any other problem ends the sign-in.
const CAN_TRY_AGAIN = new Set(['wrong_password', 'rate_limited', 'network', 'failed']);

/**
 * @param {{ email: string | null, open: (password: string) => Promise<object>, onDone: (outcome: object) => void,
 *   onNavigate: Function }} props `email` is null when the account has another address than Google (ADR 0057).
 *   `open` resolves to an outcome of finishGoogleSignIn.js, and `onDone` gets the last one
 */
export function GooglePassword({ email, open, onDone, onNavigate }) {
  const { lang } = useAccountLanguage();
  const copy = AUTH_COPY[lang].login;
  const [password, setPassword] = useState('');
  const [missing, setMissing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const button = useRef(null);
  useKeptFocus(button, sending);

  const submit = async (event) => {
    event.preventDefault();
    const field = event.currentTarget.elements.namedItem('password');
    setError(null);
    setMissing(!password);
    if (!password) {
      field.focus();
      return;
    }
    setSending(true);
    const outcome = await open(password);
    if (!CAN_TRY_AGAIN.has(outcome.problem)) {
      onDone(outcome);
      return;
    }
    setSending(false);
    setError({ code: outcome.problem });
    if (outcome.problem === 'wrong_password') field.focus();
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate lang={lang}>
      <AuthNotice lang={lang} error={error} errors={GOOGLE_COPY[lang].notices} />
      {/* Tells a password manager whose password this is. */}
      {email ? <input type="text" name="username" autoComplete="username" value={email} readOnly hidden /> : null}
      <InputField
        label={copy.password}
        name="password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(event) => { setPassword(event.target.value); setMissing(false); }}
        error={missing ? copy.fieldRequired : undefined}
        required
      />
      <Button type="submit" variant="primary" full loading={sending} className={styles.submit} ref={button}>
        {sending ? copy.submitting : copy.submit}
      </Button>
      <p className={styles.links}>
        <span>
          <button type="button" className={styles.linkButton} onClick={() => onNavigate('forgot-password')} disabled={sending}>{copy.forgotPassword}</button>
        </span>
        <span>
          <button type="button" className={styles.linkButton} onClick={() => onNavigate('login', null, { replace: true })} disabled={sending}>{GOOGLE_COPY[lang].back}</button>
        </span>
      </p>
    </form>
  );
}
