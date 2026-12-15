import { useEffect, useEffectEvent, useId, useRef } from 'react';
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

/** Compact language and theme selects rendered on the navy brand panel. */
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
      <div className={styles.stateBox} role="status" aria-live="polite">
        <span className={styles.stateIcon} aria-hidden="true">
          <LoaderCircle size={22} className={styles.spin} />
        </span>
        <h1 className={styles.stateTitle}>{copy.checkingTitle}</h1>
        <p className={styles.stateText}>{copy.checkingBody}</p>
      </div>
    );
  }

  if (login.unavailable) {
    return (
      <div className={styles.stateBox} role="alert">
        <span className={styles.stateIconError} aria-hidden="true">
          <CircleAlert size={22} />
        </span>
        <h1 className={styles.stateTitle}>{copy.unavailableTitle}</h1>
        <p className={styles.stateText}>{copy.unavailableBody}</p>
        <button
          type="button"
          className={styles.submitBtn}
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
      <span className={styles.stateIconError} aria-hidden="true">
        <CircleAlert size={22} />
      </span>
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
        <a className={styles.stateActionLink} href={login.destinationUnavailable}>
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
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const dir = lang === 'en' ? 'ltr' : 'rtl';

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

  const errorMessage = login.error === 'throttled'
    ? copy.errors.throttled(login.retryAfterSeconds && <bdi key="wait" dir="ltr">{login.retryAfterSeconds}</bdi>)
    : login.error
      ? copy.errors[login.error]
      : '';

  const emailErrText = login.fieldErrors.email ? copy.fieldErrors[login.fieldErrors.email] : '';
  const passwordErrText = login.fieldErrors.password ? copy.fieldErrors[login.fieldErrors.password] : '';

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

      <div className={styles.fields}>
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
            className={`${styles.input} ${emailErrText ? styles.inputError : ''}`}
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
          <div className={`${styles.passwordShell} ${passwordErrText ? styles.inputError : ''}`}>
            <input
              ref={passwordRef}
              id={passwordId}
              name="password"
              type={login.showPassword ? 'text' : 'password'}
              dir="ltr"
              autoComplete="current-password"
              value={login.password}
              onChange={(event) => login.setPassword(event.target.value)}
              className={styles.passwordInput}
              aria-invalid={passwordErrText ? 'true' : undefined}
              aria-describedby={passwordErrText ? passwordErrorId : undefined}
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
        </div>
      </div>

      <label className={styles.remember}>
        <span className={styles.rememberControl}>
          <input
            type="checkbox"
            checked={login.remember}
            onChange={(event) => login.setRemember(event.target.checked)}
          />
          <span>{copy.rememberLabel}</span>
        </span>
      </label>

      <button type="submit" className={styles.submitBtn} disabled={login.submitting}>
        {login.submitting ? <LoaderCircle size={18} aria-hidden="true" className={styles.spin} /> : null}
        {login.submitting ? copy.submittingLabel : copy.submitLabel}
      </button>
    </form>
  );
}
