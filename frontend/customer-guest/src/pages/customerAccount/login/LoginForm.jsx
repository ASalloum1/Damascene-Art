// The sign-in form of the #250 variant B (variant A's rules, useCustomerLogin).
import { Button } from '../../../components/Button.jsx';
import { InputField } from '../../../components/InputField.jsx';
import { useAccountLanguage } from '../format.js';
import { AUTH_COPY, requiredForHint } from './authCopy.js';
import { AuthNotice } from './AuthNotice.jsx';
import { ACTIVATION_COPY } from '../activation/activationCopy.js';
import { NewLinkButton } from '../activation/NewLink.jsx';
import { useCustomerLogin } from './useCustomerLogin.js';
import { GoogleAbove, GoogleBelow, TitleRow } from './GooglePlaces.jsx';
import styles from './authForm.module.css';

export function LoginForm({ onNavigate, onLoginSuccess, requiredFor }) {
  const { lang } = useAccountLanguage();
  const copy = AUTH_COPY[lang].login;
  const login = useCustomerLogin(onLoginSuccess);
  const hint = login.submitting ? null : requiredForHint(requiredFor, lang);

  const goRegister = () => {
    onNavigate?.('register');
  };

  return (
    <form className={styles.form} onSubmit={login.submit} noValidate lang={lang}>
      <TitleRow>
        <h1 className={styles.heading}>{copy.title}</h1>
      </TitleRow>
      <GoogleAbove />
      <AuthNotice lang={lang} error={login.error} errors={copy.errors} hint={hint} />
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
      {/* Always there, so that a screen reader announces the button when it appears. */}
      <div role="status" aria-atomic="false" className={styles.newLink}>
        {login.error?.code === 'not_activated' ? (
          <>
            <p className={styles.lede}>{ACTIVATION_COPY[lang].newLink.afterSignIn}</p>
            <NewLinkButton email={login.error.email} />
          </>
        ) : null}
      </div>
      <GoogleBelow />
      <p className={styles.links}>
        <span>
          <button type="button" className={styles.linkButton} onClick={() => onNavigate?.('forgot-password')} disabled={login.submitting}>
            {copy.forgotPassword}
          </button>
        </span>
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
