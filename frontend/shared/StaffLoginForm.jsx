import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { staffSession } from './browserStaffSession.mjs';
import { staffIdentityKey } from './staffAuth.mjs';
import { staffHome } from './staffNavigation.mjs';
import './staffLogin.css';

export default function StaffLoginForm({ standaloneRole }) {
  const [english, setEnglish] = useState(false);
  const [checking, setChecking] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const [wrongPortal, setWrongPortal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [destinationUnavailable, setDestinationUnavailable] = useState('');
  const [signedInUser, setSignedInUser] = useState(null);
  const initialCheckDone = useRef(false);
  const identity = useSyncExternalStore(staffSession.subscribe, staffSession.snapshot);
  const identityKey = staffIdentityKey(identity.user);

  const goHome = useCallback(async (user, generation, signal) => {
    setSignedInUser(user);
    const role = user.type === 'admin' ? 'admin' : 'store';
    const ports = { admin: import.meta.env.VITE_STANDALONE_ADMIN_PORT, store: import.meta.env.VITE_STANDALONE_STORE_PORT };
    if (standaloneRole && !ports[role]) {
      if (role === standaloneRole) window.location.replace('/');
      else setDestinationUnavailable('unconfigured');
      return;
    }
    const target = staffHome(user.type, window.location, ports);
    const url = new URL(target, window.location.origin);
    if (url.origin !== window.location.origin) {
      try { await fetch(url.origin, { mode: 'no-cors', signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]) }); }
      catch {
        if (!signal.aborted && staffSession.snapshot().generation === generation) setDestinationUnavailable(url.toString());
        return;
      }
    }
    const current = staffSession.snapshot();
    if (signal.aborted || current.status !== 'ready' || current.generation !== generation || staffIdentityKey(current.user) !== staffIdentityKey(user)) return;
    window.location.replace(url.toString());
  }, [standaloneRole]);

  useEffect(() => {
    staffSession.check();
  }, []);

  useEffect(() => {
    if (identity.status === 'checking' || identity.status === 'refreshing') {
      if (identity.status === 'refreshing' || !initialCheckDone.current) setChecking(true);
      return undefined;
    }
    initialCheckDone.current = true;
    setChecking(false);
    setUnavailable(identity.status === 'unavailable');
    if (!identity.user || identity.status !== 'ready') {
      setSignedInUser(null);
      setDestinationUnavailable('');
      return undefined;
    }

    setDestinationUnavailable('');
    setSignedInUser(identity.user);
    const controller = new AbortController();
    goHome(identity.user, identity.generation, controller.signal);
    return () => controller.abort();
  }, [identity.status, identity.generation, identityKey, goHome]);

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

  const errors = english
    ? { wrongPortal: 'This account belongs to the customer portal.', disabled: 'This account is disabled.', credentials: 'Email or password is incorrect.', unavailable: 'Unable to sign in. Please try again.' }
    : { wrongPortal: 'هذا الحساب مخصّص للزبائن.', disabled: 'هذا الحساب معطّل.', credentials: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.', unavailable: 'تعذّر تسجيل الدخول، حاول مرة أخرى.' };
  if (checking) return <p role="status">جارٍ التحقق من الجلسة...</p>;
  if (unavailable) return <p role="alert">تعذّر التحقق من الجلسة، حاول تحديث الصفحة.</p>;
  if (destinationUnavailable) return <div lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}><p>{english ? 'Signed in as' : 'تم تسجيل الدخول باسم'} {`${signedInUser?.first_name || ''} ${signedInUser?.last_name || ''}`.trim() || signedInUser?.email}</p><p role="alert">{english ? 'Your dashboard is unavailable.' : 'لوحة دورك غير متاحة حالياً.'} {destinationUnavailable !== 'unconfigured' ? <a href={destinationUnavailable}>{english ? 'Try again' : 'حاول مجدداً'}</a> : null}</p></div>;
  return (
    <div className="staff-login" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <form className="staff-login__card" onSubmit={submit}>
        <button className="staff-login__language" type="button" onClick={() => setEnglish(!english)}>{english ? 'العربية' : 'English'}</button>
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
