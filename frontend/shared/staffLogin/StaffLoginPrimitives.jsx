import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import {
  CircleAlert,
  Clock,
  Eye,
  EyeOff,
  Globe,
  LoaderCircle,
  Monitor,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { STAFF_LOGIN_COPY } from './staffLoginCopy.js';
import styles from './StaffLoginPrimitives.module.css';

export function StaffNotice({ tone = 'error', children }) {
  const Icon = tone === 'warning' ? Clock : CircleAlert;
  return (
    <div
      className={tone === 'warning' ? styles.noticeWarning : styles.noticeError}
      role="alert"
    >
      <Icon size={18} aria-hidden="true" className={styles.noticeIcon} />
      <div>{children}</div>
    </div>
  );
}

/** Language and theme, on the walnut side. */
export function CompactPreferenceSelects() {
  const { preferences, setPreference } = useAuthPreferences();
  const lang = preferences.language === 'en' ? 'en' : 'ar';
  const copy = STAFF_LOGIN_COPY[lang];
  const ThemeIcon = preferences.theme === 'dark' ? Moon : preferences.theme === 'light' ? Sun : Monitor;

  return (
    <div className={styles.compactPrefs}>
      <span className={styles.selectField}>
        <Globe size={14} aria-hidden="true" className={styles.selectLeadingIcon} />
        <select
          aria-label={copy.languageLabel}
          value={preferences.language}
          onChange={(event) => setPreference('language', event.target.value)}
        >
          <option value="ar">العربية</option>
          <option value="en">English</option>
        </select>
      </span>
      <span className={styles.selectField}>
        <ThemeIcon size={14} aria-hidden="true" className={styles.selectLeadingIcon} />
        <select
          aria-label={copy.appearanceLabel}
          value={preferences.theme}
          onChange={(event) => setPreference('theme', event.target.value)}
        >
          <option value="system">{copy.themeOptions.system}</option>
          <option value="light">{copy.themeOptions.light}</option>
          <option value="dark">{copy.themeOptions.dark}</option>
        </select>
      </span>
    </div>
  );
}

/** Non-form session states (checking, unavailable, destination unavailable). */
export function StaffStatePanel({ login, lang }) {
  const copy = STAFF_LOGIN_COPY[lang].states;

  if (login.checking) {
    return (
      <div className={styles.stateWaiting} role="status" aria-live="polite">
        <LoaderCircle size={28} strokeWidth={1.75} className={`${styles.stateIcon} ${styles.spin}`} aria-hidden="true" />
        <h1 className={styles.stateTitle}>{copy.checkingTitle}</h1>
        <p className={styles.stateText}>{copy.checkingBody}</p>
      </div>
    );
  }

  if (login.unavailable) {
    return (
      <div className={styles.stateBox} role="alert">
        <CircleAlert size={28} strokeWidth={1.75} className={styles.stateIconError} aria-hidden="true" />
        <h1 className={styles.stateTitle}>{copy.unavailableTitle}</h1>
        <p className={styles.stateText}>{copy.unavailableBody}</p>
        <button
          type="button"
          className={styles.stateAction}
          onClick={login.retrySessionCheck}
          disabled={login.isRetrying}
        >
          <RefreshCw size={16} aria-hidden="true" className={login.isRetrying ? styles.spin : undefined} />
          {login.isRetrying ? copy.retrying : copy.retry}
        </button>
      </div>
    );
  }

  return (
    <div className={styles.stateBox}>
      <CircleAlert size={28} strokeWidth={1.75} className={styles.stateIconError} aria-hidden="true" />
      <h1 className={styles.stateTitle}>{copy.destinationTitle}</h1>
      {login.signedInName || login.signedInEmail ? (
        <p className={styles.stateIdentity}>
          {copy.signedInAs}: {login.signedInName
            ? <bdi>{login.signedInName}</bdi>
            : <bdi dir="ltr">{login.signedInEmail}</bdi>}
        </p>
      ) : null}
      <p className={styles.stateText} role="alert">{copy.destinationBody}</p>
      {login.destinationUnavailable && login.destinationUnavailable !== 'unconfigured' ? (
        <a className={styles.stateAction} href={login.destinationUnavailable}>
          {copy.tryOpenAgain}
        </a>
      ) : null}
    </div>
  );
}

/** Accessible staff sign-in form fields. */
export function StaffCredentialsForm({ login, lang, customerLoginHref }) {
  const copy = STAFF_LOGIN_COPY[lang];
  const emailId = useId();
  const emailErrorId = useId();
  const passwordId = useId();
  const passwordErrorId = useId();
  const passwordHintId = useId();
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const dir = lang === 'en' ? 'ltr' : 'rtl';
  const [capsLock, setCapsLock] = useState(false);
  const readCapsLock = (event) => setCapsLock(Boolean(event.getModifierState?.('CapsLock')));

  // With a mouse and a keyboard the reader can type at once. On a phone a focus would raise the keyboard over the page.
  useEffect(() => {
    if (!document.activeElement?.matches('input, select, button, a') && window.matchMedia('(pointer: fine)').matches) emailRef.current?.focus();
  }, []);

  // After a refusal the password is what is typed again.
  useEffect(() => {
    if (!login.refusals) return;
    passwordRef.current?.focus();
    passwordRef.current?.select();
  }, [login.refusals]);

  const focusFirstError = useEffectEvent(() => {
    if (login.fieldErrors.email) {
      emailRef.current?.focus();
    } else if (login.fieldErrors.password) {
      passwordRef.current?.focus();
    }
  });

  useEffect(() => {
    if (login.validationCount) focusFirstError();
  }, [login.validationCount]);

  const wait = login.error === 'throttled' ? login.retryAfterSeconds : null;
  // A timer inside the alert is not read out every second.
  const errorMessage = wait
    ? copy.errors.wait(wait, <bdi key="wait" dir="ltr" role="timer">{wait}</bdi>)
    : login.error
      ? copy.errors[login.error]
      : '';

  const emailErrText = login.fieldErrors.email ? copy.fieldErrors[login.fieldErrors.email] : '';
  const passwordErrText = login.fieldErrors.password ? copy.fieldErrors[login.fieldErrors.password] : '';
  const passwordHint = /[\u0600-\u06FF]/.test(login.password) ? copy.arabicKeys : capsLock ? copy.capsLock : '';

  return (
    <form className={styles.form} onSubmit={login.submit} noValidate lang={lang} dir={dir}>
      {errorMessage ? (
        <StaffNotice tone={login.error === 'throttled' ? 'warning' : 'error'}>
          {errorMessage}
          {login.wrongPortal ? (
            <>
              {' '}
              <a href={customerLoginHref}>{copy.customerLink}</a>
            </>
          ) : null}
        </StaffNotice>
      ) : null}

      <div className={styles.field}>
        <label className={styles.label} htmlFor={emailId}>
          {copy.emailLabel}
        </label>
        <input
          ref={emailRef}
          id={emailId}
          name="email"
          type="email"
          dir="ltr"
          inputMode="email"
          autoComplete="username"
          spellCheck={false}
          placeholder={copy.emailPlaceholder}
          value={login.email}
          onChange={(event) => login.setEmail(event.target.value)}
          className={styles.input}
          aria-invalid={emailErrText ? 'true' : undefined}
          aria-describedby={emailErrText ? emailErrorId : undefined}
          required
        />
        {emailErrText ? (
          <p id={emailErrorId} className={styles.fieldError} role="alert">
            {emailErrText}
          </p>
        ) : null}
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor={passwordId}>
          {copy.passwordLabel}
        </label>
        <div className={styles.passwordShell}>
          <input
            ref={passwordRef}
            id={passwordId}
            name="password"
            type={login.showPassword ? 'text' : 'password'}
            dir="ltr"
            autoComplete="current-password"
            value={login.password}
            onChange={(event) => login.setPassword(event.target.value)}
            onKeyDown={readCapsLock}
            onKeyUp={readCapsLock}
            onBlur={() => setCapsLock(false)}
            className={styles.passwordInput}
            aria-invalid={passwordErrText ? 'true' : undefined}
            aria-describedby={passwordErrText ? passwordErrorId : passwordHint ? passwordHintId : undefined}
            required
          />
          <button
            type="button"
            className={styles.passwordToggle}
            onClick={login.toggleShowPassword}
            aria-label={login.showPassword ? copy.hidePassword : copy.showPassword}
            aria-pressed={login.showPassword}
          >
            {login.showPassword
              ? <EyeOff size={18} aria-hidden="true" />
              : <Eye size={18} aria-hidden="true" />}
          </button>
        </div>
        {passwordErrText ? (
          <p id={passwordErrorId} className={styles.fieldError} role="alert">
            {passwordErrText}
          </p>
        ) : null}
        <p id={passwordHintId} className={styles.fieldHint} role="status" hidden={!passwordHint}>{passwordHint}</p>
      </div>

      <label className={styles.remember}>
        <input
          type="checkbox"
          checked={login.remember}
          onChange={(event) => login.setRemember(event.target.checked)}
        />
        <span>{copy.rememberLabel}</span>
      </label>

      <button type="submit" className={styles.submitBtn} disabled={login.submitting || Boolean(wait)}>
        {login.submitting ? <LoaderCircle size={18} aria-hidden="true" className={styles.spin} /> : null}
        {login.submitting ? copy.submittingLabel : copy.submitLabel}
      </button>
    </form>
  );
}
