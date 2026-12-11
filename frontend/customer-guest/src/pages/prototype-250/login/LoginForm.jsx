// The sign-in form of the #250 variants B and C (variant A's rules, useCustomerLogin).
import { Button } from '../../../components/Button.jsx';
import { InputField } from '../../../components/InputField.jsx';
import { rememberVariant } from '../../../prototype/prototypeParams.js';
import { useAccountLanguage } from '../format.js';
import { AUTH_COPY, requiredForHint } from './authCopy.js';
import { AuthNotice } from './AuthNotice.jsx';
import { useCustomerLogin } from './useCustomerLogin.js';
import styles from './authForm.module.css';

export function LoginForm({ onNavigate, onLoginSuccess, requiredFor, variant, showHeading = true }) {
  const { lang } = useAccountLanguage();
  const copy = AUTH_COPY[lang].login;
  const login = useCustomerLogin(onLoginSuccess);
  const hint = requiredForHint(requiredFor, lang);

  const goRegister = () => {
    rememberVariant('register', variant);
    onNavigate?.('register');
  };

  return (
    <form className={styles.form} onSubmit={login.submit} noValidate lang={lang}>
      {showHeading ? <h1 className={styles.heading}>{copy.title}</h1> : null}
      {hint ? <AuthNotice tone="info">{hint}</AuthNotice> : null}
      {login.error ? (
        <AuthNotice>
          {copy.errors[login.error]}
          {login.error === 'wrong_portal' ? <> <a href="/staff/login">{copy.staff}</a></> : null}
        </AuthNotice>
      ) : null}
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
