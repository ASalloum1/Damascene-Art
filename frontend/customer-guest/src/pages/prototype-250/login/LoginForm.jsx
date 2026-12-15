// The sign-in form of the #250 variant B (variant A's rules, useCustomerLogin).
import { useEffect } from 'react';
import { Button } from '../../../components/Button.jsx';
import { InputField } from '../../../components/InputField.jsx';
import { useToast } from '../../../components/toastContext.js';
import { rememberVariant } from '../../../prototype/prototypeParams.js';
import { useAccountLanguage } from '../format.js';
import { AUTH_COPY, requiredForHint } from './authCopy.js';
import { useCustomerLogin } from './useCustomerLogin.js';
import styles from './authForm.module.css';

export function LoginForm({ onNavigate, onLoginSuccess, requiredFor, variant, showHeading = true }) {
  const { lang } = useAccountLanguage();
  const copy = AUTH_COPY[lang].login;
  const login = useCustomerLogin(onLoginSuccess);
  const { showToast, dismissToast } = useToast();
  const { error, submitting } = login;
  const message = error ? copy.errors[error.code] : requiredForHint(requiredFor, lang);

  useEffect(() => {
    if (!message || submitting) return;
    const id = showToast({
      message, type: error ? 'error' : 'info', lang,
      dismissLabel: lang === 'en' ? 'Close notification' : 'إغلاق الإشعار',
    });
    return () => dismissToast(id);
  }, [message, error, submitting, lang, showToast, dismissToast]);

  const goRegister = () => {
    rememberVariant('register', variant);
    onNavigate?.('register');
  };

  return (
    <form className={styles.form} onSubmit={login.submit} noValidate lang={lang}>
      {showHeading ? <h1 className={styles.heading}>{copy.title}</h1> : null}
      <div className={styles.fields}>
        <InputField
          label={copy.email}
          name="email"
          type="email"
          autoComplete="email"
          placeholder="email@example.com"
          value={login.email}
          onChange={(event) => login.setEmail(event.target.value)}
          error={login.missing.email ? copy.fieldRequired : undefined}
          required
        />
        <InputField
          label={copy.password}
          name="password"
          type="password"
          autoComplete="current-password"
          value={login.password}
          onChange={(event) => login.setPassword(event.target.value)}
          error={login.missing.password ? copy.fieldRequired : undefined}
          required
        />
      </div>
      <label className={styles.remember}>
        <input type="checkbox" checked={login.remember} onChange={(event) => login.setRemember(event.target.checked)} />
        <span>
          {copy.remember}
          <span className={styles.rememberHint}>{copy.rememberHint}</span>
        </span>
      </label>
      <Button type="submit" variant="primary" full loading={login.submitting} className={styles.submit}>
        {login.submitting ? copy.submitting : copy.submit}
      </Button>
      <p className={styles.links}>
        <span>
          {copy.noAccount}{' '}
          <button type="button" className={styles.linkButton} onClick={goRegister} disabled={login.submitting}>
            {copy.register}
          </button>
        </span>
        <span>
          {copy.staffLine}{' '}
          <a className={styles.linkButton} href="/staff/login">{copy.staff}</a>
        </span>
      </p>
    </form>
  );
}
