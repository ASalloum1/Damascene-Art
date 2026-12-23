// The page that Google sends the customer back to, /login/google (#390, ADR 0057), in the frame of the
// approved sign-in page (#250 B). It finishes the sign-in and leaves. Two people read something here: staff,
// whose notice holds a link, which a toast does not (ADR 0034), and a customer whose account wants its
// password once (#391).
import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '../../../components/toastContext.js';
import { isSignedIn } from '../../../api/customerAuth.js';
import { useApi } from '../../../context/apiContext.js';
import { useAccountLanguage } from '../format.js';
import { AUTH_COPY } from './authCopy.js';
import { AuthSplitFrame } from './AuthSplitFrame.jsx';
import { finishGoogleSignIn, openWithGoogle } from './finishGoogleSignIn.js';
import { GOOGLE_COPY } from './googleCopy.js';
import { GooglePassword } from './GooglePassword.jsx';
import { takeGoogleReturn } from './googleReturnAddress.js';
import button from '../../../components/Button.module.css';
import styles from './authForm.module.css';

export default function GoogleReturn({ onNavigate, onLoginSuccess }) {
  const { lang } = useAccountLanguage();
  const { buildRequestInit } = useApi();
  const { showToast } = useToast();
  const [staffLogin, setStaffLogin] = useState(null);
  // The state stays in memory, so that neither the address, the history nor the storage of the browser holds it.
  const [passwordStep, setPasswordStep] = useState(null);
  const finished = useRef(false);
  const latest = useRef(null);
  const copy = GOOGLE_COPY[lang];

  useEffect(() => {
    latest.current = { lang, onNavigate, onLoginSuccess, showToast };
  });

  const settle = useCallback(async ({ user, problem, loginUrl, email }) => {
    const leave = (notice) => {
      const { lang: language, onNavigate: navigate, showToast: show } = latest.current;
      const message = notice && (GOOGLE_COPY[language].notices[notice] ?? GOOGLE_COPY[language].notices.failed);
      if (message) show({ type: notice === 'cancelled' ? 'info' : 'error', message, lang: language, duration: 8000 });
      navigate('login', null, { replace: true });
    };

    if (user) latest.current.onLoginSuccess(user);
    else if (problem === 'wrong_portal') setStaffLogin(loginUrl);
    else if (problem === 'not_activated') latest.current.onNavigate('check-email', { email }, { replace: true });
    // Back to this page after the sign-in, or the same answer in a second tab.
    else if (problem === 'google_sign_in_expired' && await isSignedIn({ checkAgain: true })) leave(null);
    else leave(problem);
  }, []);

  useEffect(() => {
    // One answer, one sign-in: a second request would say that the first has used it.
    if (finished.current) return;
    finished.current = true;

    const answer = takeGoogleReturn();
    void finishGoogleSignIn(answer, { buildRequestInit, lang: latest.current.lang }).then((outcome) => {
      if (outcome.problem === 'password_needed') setPasswordStep({ state: answer.state, email: outcome.email });
      else return settle(outcome);
    });
  }, [buildRequestInit, settle]);

  const asksForPassword = passwordStep && !staffLogin;

  return (
    <AuthSplitFrame line={AUTH_COPY[lang].loginLine}>
      <header role="status">
        <h1 className={styles.heading}>{staffLogin ? copy.staff.title : asksForPassword ? copy.password.title : copy.working}</h1>
        {staffLogin ? <p className={styles.lede}>{copy.staff.line}</p> : null}
        {asksForPassword ? (
          <p className={styles.lede}>
            {passwordStep.email ? (
              <>{copy.password.line[0]}<bdi dir="ltr" className={styles.address}>{passwordStep.email}</bdi>{copy.password.line[1]}</>
            ) : copy.password.linkedLine}
          </p>
        ) : null}
      </header>
      {asksForPassword ? (
        <GooglePassword
          email={passwordStep.email}
          open={(password) => openWithGoogle({ state: passwordStep.state, password }, { buildRequestInit, lang })}
          onDone={settle}
          onNavigate={onNavigate}
        />
      ) : null}
      {staffLogin ? (
        <>
          <a className={[button.btn, button.primary, button.md, button.full, styles.submit].join(' ')} href={staffLogin}>{copy.staff.go}</a>
          <p className={styles.links}>
            <span>
              <button type="button" className={styles.linkButton} onClick={() => onNavigate('login', null, { replace: true })}>{copy.back}</button>
            </span>
          </p>
        </>
      ) : null}
    </AuthSplitFrame>
  );
}
