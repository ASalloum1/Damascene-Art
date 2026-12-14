import { useEffect, useId, useRef } from 'react';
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
import './customSelect.css';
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

/** Compact language and theme selects; use `onNavy` when placed inside the dark navy bar or panel. */
export function CompactPreferenceSelects({ onNavy = false }) {
  const { preferences, setPreference } = useAuthPreferences();
  const lang = preferences.language === 'en' ? 'en' : 'ar';
  const copy = STAFF_LOGIN_COPY[lang];
  const ThemeIcon = preferences.theme === 'dark' ? Moon : preferences.theme === 'light' ? Sun : Monitor;
  const selectClass = `staff-custom-select${onNavy ? ' staff-custom-select--navy' : ''}`;
  const iconClass = `${styles.selectLeadingIcon}${onNavy ? ` ${styles.selectLeadingIconOnNavy}` : ''}`;

  return (
    <div className={styles.compactPrefs}>
      <span className={styles.selectField}>
        <Globe size={14} aria-hidden="true" className={iconClass} />
        <select
          className={selectClass}
          aria-label={copy.languageLabel}
          value={preferences.language}
          onChange={(event) => setPreference('language', event.target.value)}
        >
          <option value="ar">العربية</option>
          <option value="en">English</option>
        </select>
      </span>
      <span className={styles.selectField}>
        <ThemeIcon size={14} aria-hidden="true" className={iconClass} />
        <select
          className={selectClass}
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

/** Segmented language and theme controls for open architectural surfaces (Variant B). */
export function SegmentedPreferenceControls() {
  const { preferences, setPreference } = useAuthPreferences();
  const lang = preferences.language === 'en' ? 'en' : 'ar';
  const copy = STAFF_LOGIN_COPY[lang];

  const themeItems = [
    { value: 'system', label: copy.themeOptions.system, Icon: Monitor },
    { value: 'light', label: copy.themeOptions.light, Icon: Sun },
    { value: 'dark', label: copy.themeOptions.dark, Icon: Moon },
  ];

  return (
    <div className={styles.segmentedGroup}>
      <div className={styles.segmentedControl} role="group" aria-label={copy.languageLabel}>
        <button
          type="button"
          className={`${styles.segmentedBtn} ${lang === 'ar' ? styles.segmentedBtnActive : ''}`}
          aria-pressed={lang === 'ar'}
          onClick={() => setPreference('language', 'ar')}
        >
          عربي
        </button>
        <button
          type="button"
          className={`${styles.segmentedBtn} ${lang === 'en' ? styles.segmentedBtnActive : ''}`}
          aria-pressed={lang === 'en'}
          onClick={() => setPreference('language', 'en')}
        >
          EN
        </button>
      </div>
      <div className={styles.segmentedControl} role="group" aria-label={copy.appearanceLabel}>
        {themeItems.map((item) => {
          const active = preferences.theme === item.value;
          const Glyph = item.Icon;
          return (
            <button
              key={item.value}
              type="button"
              className={`${styles.segmentedBtn} ${active ? styles.segmentedBtnActive : ''}`}
              aria-pressed={active}
              aria-label={item.label}
              title={item.label}
              onClick={() => setPreference('theme', item.value)}
            >
              <Glyph size={15} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Shared non-form session states (checking, unavailable, destination unavailable). */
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
      {login.signedInName ? (
        <p className={styles.stateIdentity}>
          {copy.signedInAs}: {login.signedInName}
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

/**
 * Core accessible staff sign-in form fields.
 * Remember-me display mode is explicit (`rememberStyle`: 'hint' | 'badge').
 */
export function StaffCredentialsForm({ login, lang, rememberStyle = 'hint' }) {
  const copy = STAFF_LOGIN_COPY[lang];
  const emailId = useId();
  const emailErrorId = useId();
  const passwordId = useId();
  const passwordErrorId = useId();
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const dir = lang === 'en' ? 'ltr' : 'rtl';

  useEffect(() => {
    if (!login.validationCount) return;
    if (login.fieldErrors.email) {
      emailRef.current?.focus();
    } else if (login.fieldErrors.password) {
      passwordRef.current?.focus();
    }
  }, [login.validationCount, login.fieldErrors.email, login.fieldErrors.password]);

  const errorMessage = login.error === 'throttled'
    ? copy.errors.throttled(login.retryAfterSeconds)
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
              <a href="/login">{copy.customerLink}</a>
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

      <label className={`${styles.remember} ${rememberStyle === 'plain' ? styles.rememberPlain : ''}`}>
        <span className={styles.rememberControl}>
          <input
            type="checkbox"
            checked={login.remember}
            onChange={(event) => login.setRemember(event.target.checked)}
          />
          <span>
            {copy.rememberLabel}
            {rememberStyle === 'hint' ? (
              <span className={styles.rememberHint}>{copy.rememberHint}</span>
            ) : null}
          </span>
        </span>
        {rememberStyle === 'badge' ? (
          <span className={styles.rememberBadge}>{copy.rememberBadge}</span>
        ) : null}
      </label>

      <button type="submit" className={styles.submitBtn} disabled={login.submitting}>
        {login.submitting ? <LoaderCircle size={18} aria-hidden="true" className={styles.spin} /> : null}
        {login.submitting ? copy.submittingLabel : copy.submitLabel}
      </button>
    </form>
  );
}
