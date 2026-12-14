import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { staffSession } from './browserStaffSession.mjs';
import { staffIdentityKey } from './staffAuth.mjs';
import { staffHome } from './staffNavigation.mjs';
import { AuthPreferenceControls } from './AuthPreferences.jsx';
import { useAuthPreferences } from './authPreferencesContext.js';
import { useStaffLoginPrefs, useStaffLoginVariant } from './staffLogin/staffLoginPrototype.mjs';
import { StaffLoginPrototypeSwitcher } from './staffLogin/StaffLoginPrototypeSwitcher.jsx';
import StaffLoginVariantA from './staffLogin/StaffLoginVariantA.jsx';
import StaffLoginVariantB from './staffLogin/StaffLoginVariantB.jsx';
import StaffLoginVariantC from './staffLogin/StaffLoginVariantC.jsx';
import './staffLogin.css';

function BaselineStaffLoginForm({ standaloneRole }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const [wrongPortal, setWrongPortal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [destinationUnavailable, setDestinationUnavailable] = useState('');
  const initialCheckDone = useRef(false);
  const identity = useSyncExternalStore(staffSession.subscribe, staffSession.snapshot);
  const identityKey = staffIdentityKey(identity.user);
  const userType = identity.user?.type ?? identity.user?.actor_type;
  const direction = english ? 'ltr' : 'rtl';
  const checking = identity.status === 'refreshing'
    || (identity.status === 'checking' && (!initialCheckDone.current || isRetrying));
  const unavailable = identity.status === 'unavailable';

  const goHome = useCallback(async (type, generation, expectedIdentityKey, signal) => {
    const role = type === 'admin' ? 'admin' : 'store';
    const ports = { admin: import.meta.env.VITE_STANDALONE_ADMIN_PORT, store: import.meta.env.VITE_STANDALONE_STORE_PORT };
    if (standaloneRole && !ports[role]) {
      if (role === standaloneRole) window.location.replace('/');
      else setDestinationUnavailable('unconfigured');
      return;
    }
    const target = staffHome(type, window.location, ports);
    const url = new URL(target, window.location.origin);
    if (url.origin !== window.location.origin) {
      try { await fetch(url.origin, { mode: 'no-cors', signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]) }); }
      catch {
        if (!signal.aborted && staffSession.snapshot().generation === generation) setDestinationUnavailable(url.toString());
        return;
      }
    }
    const current = staffSession.snapshot();
    if (signal.aborted || current.status !== 'ready' || current.generation !== generation || staffIdentityKey(current.user) !== expectedIdentityKey) return;
    window.location.replace(url.toString());
  }, [standaloneRole]);

  useEffect(() => {
    staffSession.check();
  }, []);

  useEffect(() => {
    if (identity.status === 'checking' || identity.status === 'refreshing') {
      return undefined;
    }
    initialCheckDone.current = true;
    if (!identityKey || !userType || identity.status !== 'ready') {
      setDestinationUnavailable('');
      return undefined;
    }

    setDestinationUnavailable('');
    const controller = new AbortController();
    goHome(userType, identity.generation, identityKey, controller.signal);
    return () => controller.abort();
  }, [identity.status, identity.generation, identityKey, userType, goHome]);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setWrongPortal(false);
    setSubmitting(true);
    try {
      const response = await staffSession.login(email, password, remember);
      const body = await response.json().catch(() => ({}));
      if (response.ok && body.data?.user) {
        return;
      }
      setWrongPortal(body.code === 'wrong_portal');
      setError(body.code === 'wrong_portal' ? 'wrongPortal'
        : body.code === 'account_disabled' ? 'disabled'
          : response.status === 401 ? 'credentials' : 'unavailable');
    } catch {
      setError('unavailable');
    } finally { setSubmitting(false); }
  }

  async function retrySessionCheck() {
    setIsRetrying(true);
    try {
      await staffSession.check();
    } finally {
      setIsRetrying(false);
    }
  }

  const errors = english
    ? { wrongPortal: 'This account belongs to the customer portal.', disabled: 'This account is disabled.', credentials: 'Email or password is incorrect.', unavailable: 'Unable to sign in. Please try again.' }
    : { wrongPortal: 'هذا الحساب مخصّص للزبائن.', disabled: 'هذا الحساب معطّل.', credentials: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.', unavailable: 'تعذّر تسجيل الدخول، حاول مرة أخرى.' };
  if (checking) {
    return (
      <div className="staff-login staff-login--state auth-theme-surface" lang={preferences.language} dir={direction} data-auth-theme={preferences.theme}>
        <div className="staff-login__card auth-theme-card" role="status">
          <AuthPreferenceControls />
          <p>{english ? 'Checking your session...' : 'جارٍ التحقق من الجلسة...'}</p>
        </div>
      </div>
    );
  }
  if (unavailable) {
    return (
      <div className="staff-login staff-login--state auth-theme-surface" lang={preferences.language} dir={direction} data-auth-theme={preferences.theme}>
        <div className="staff-login__card auth-theme-card" role="alert">
          <AuthPreferenceControls />
          <p>{english ? 'Could not verify your session. Please try again.' : 'تعذّر التحقق من الجلسة، حاول تحديث الصفحة.'}</p>
          <button type="button" onClick={retrySessionCheck}>{english ? 'Try again' : 'إعادة المحاولة'}</button>
        </div>
      </div>
    );
  }
  if (destinationUnavailable) {
    const signedInUser = identity.user;
    return (
      <div className="staff-login staff-login--state auth-theme-surface" lang={preferences.language} dir={direction} data-auth-theme={preferences.theme}>
        <div className="staff-login__card auth-theme-card">
          <AuthPreferenceControls />
          <p>{english ? 'Signed in as' : 'تم تسجيل الدخول باسم'} {`${signedInUser?.first_name || ''} ${signedInUser?.last_name || ''}`.trim() || signedInUser?.email}</p>
          <p role="alert">{english ? 'Your dashboard is unavailable.' : 'لوحة دورك غير متاحة حالياً.'} {destinationUnavailable !== 'unconfigured' ? <a href={destinationUnavailable}>{english ? 'Try again' : 'حاول مجدداً'}</a> : null}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="staff-login auth-theme-surface" lang={preferences.language} dir={direction} data-auth-theme={preferences.theme}>
      <form className="staff-login__card auth-theme-card" onSubmit={submit}>
        <AuthPreferenceControls />
        <h1>{english ? 'Staff sign in' : 'دخول المدراء'}</h1>
        {error ? <p role="alert">{errors[error]} {wrongPortal ? <a href="/login">{english ? 'Customer sign in' : 'دخول الزبائن'}</a> : null}</p> : null}
        <label>{english ? 'Email address' : 'البريد الإلكتروني'}<input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required dir="ltr" /></label>
        <label>{english ? 'Password' : 'كلمة المرور'}<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required dir="ltr" /></label>
        <label className="staff-login__remember"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /> {english ? 'Remember me' : 'تذكرني'}</label>
        <button type="submit" disabled={submitting}>{english ? 'Sign in' : 'تسجيل الدخول'}</button>
      </form>
    </div>
  );
}

export default function StaffLoginForm(props) {
  const variant = useStaffLoginVariant();
  const prefsPlacement = useStaffLoginPrefs();

  return (
    <>
      {variant === 'a' ? (
        <StaffLoginVariantA {...props} prefsPlacement={prefsPlacement} />
      ) : variant === 'b' ? (
        <StaffLoginVariantB {...props} />
      ) : variant === 'c' ? (
        <StaffLoginVariantC {...props} />
      ) : (
        <BaselineStaffLoginForm {...props} />
      )}
      <StaffLoginPrototypeSwitcher currentVariant={variant} currentPrefs={prefsPlacement} />
    </>
  );
}
