import { useEffect, useState } from 'react';
import { createStaffClient } from './staffSession.mjs';
import './staffLogin.css';

const client = createStaffClient({
  origin: window.location.origin,
  cookie: () => document.cookie,
  fetcher: (...args) => fetch(...args),
});

function destination(user) {
  const home = user?.type === 'admin' ? '/admin/' : '/store/';
  const next = new URLSearchParams(window.location.search).get('next');
  return next && next.startsWith(home) && !next.includes('\\') ? next : home;
}

export default function StaffLoginForm() {
  const [english, setEnglish] = useState(false);
  const [checking, setChecking] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const [wrongPortal, setWrongPortal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    client.request('/api/staff/me', { signal: controller.signal })
      .then(async (response) => {
        if (response.ok) window.location.replace(destination((await response.json()).data.user));
        else if (response.status === 401) setChecking(false);
        else { setUnavailable(true); setChecking(false); }
      })
      .catch(() => { if (!controller.signal.aborted) { setUnavailable(true); setChecking(false); } });
    return () => controller.abort();
  }, []);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setWrongPortal(false);
    setSubmitting(true);
    try {
      const response = await client.request('/api/staff/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, remember }),
      }, { purpose: 'guest' });
      const body = await response.json().catch(() => ({}));
      if (response.ok && body.data?.user) {
        window.location.replace(destination(body.data.user));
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
