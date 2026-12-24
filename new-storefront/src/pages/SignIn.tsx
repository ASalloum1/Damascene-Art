import { Eye, EyeOff } from 'lucide-react';
import { useRef, useState, type SyntheticEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { ApiError } from '../lib/api';
import { useLang } from '../lib/lang';
import { addLater, useSession } from '../lib/session';
import { useTitle } from '../lib/title';

export function SignIn() {
  const { t } = useLang();
  const { state, signIn, add } = useSession();
  const go = useNavigate();
  const from = ((useLocation().state as { from?: string } | null)?.from) ?? '/';
  const [seen, setSeen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field: 'email' | 'password' | null; text: string } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  useTitle(t('تسجيل الدخول', 'Sign in'));

  const say = (field: 'email' | 'password' | null, text: string) => { setError({ field, text }); if (field) form.current?.querySelector<HTMLInputElement>(`[name=${field}]`)?.focus(); };
  const send = async (event: SyntheticEvent) => {
    event.preventDefault();
    const data = new FormData(form.current!), email = String(data.get('email')).trim(), password = String(data.get('password'));
    if (!/^\S+@\S+\.\S+$/.test(email)) { say('email', t('اكتب بريدك كاملاً، مثل name@example.com.', 'Write your whole email, like name@example.com.')); return; }
    if (!password) { say('password', t('اكتب كلمة المرور.', 'Write your password.')); return; }
    setBusy(true); setError(null);
    try {
      await signIn(email, password, data.get('remember') === 'on');
      const later = addLater.take();
      if (later) { const refused = await add(later.product, later.count).then(() => null, (problem) => (problem instanceof ApiError && problem.code) || 'failed'); void go('/cart', { replace: true, state: refused ? { refused } : null }); return; }
      void go(from, { replace: true });
    } catch (problem) {
      setBusy(false);
      const status = problem instanceof ApiError ? problem.status : 0, code = problem instanceof ApiError ? problem.code : null;
      if (status === 401) say('password', t('البريد أو كلمة المرور غير صحيحة.', 'The email or the password is wrong.'));
      else if (code === 'not_activated') say(null, t('فعّل حسابك أولاً من الرابط الذي أرسلناه إلى بريدك.', 'Activate your account first, from the link we sent to your email.'));
      else if (status === 429) say(null, t('محاولات كثيرة. انتظر دقيقة ثم حاول.', 'Too many tries. Wait a minute, then try again.'));
      else say(null, t('لم يتم تسجيل الدخول. تحقق من الاتصال ثم حاول مجدداً.', 'You are not signed in. Check your connection, then try again.'));
    }
  };
  if (state === 'in' && !busy) return <Navigate to={from} replace />;
  return (
    <div className="sign">
      <form ref={form} onSubmit={send} noValidate>
        <h1>{t('أهلاً بك', 'Welcome')}</h1>
        <p>{t('سجّل الدخول لتضيف إلى سلتك وتتابع طلباتك.', 'Sign in to add to your cart and follow your orders.')}</p>
        <label>{t('البريد الإلكتروني', 'Email')}
          <input name="email" type="email" dir="ltr" autoComplete="email" inputMode="email" spellCheck={false} aria-invalid={error?.field === 'email' || undefined} aria-describedby={error ? 'sign-error' : undefined} />
        </label>
        <label>{t('كلمة المرور', 'Password')}
          <span className="password" dir="ltr">
            <input name="password" type={seen ? 'text' : 'password'} dir="ltr" autoComplete="current-password" aria-invalid={error?.field === 'password' || undefined} aria-describedby={error ? 'sign-error' : undefined} />
            <button type="button" onClick={() => setSeen((was) => !was)} aria-pressed={seen} aria-label={t('أظهر كلمة المرور', 'Show the password')}>{seen ? <EyeOff aria-hidden /> : <Eye aria-hidden />}</button>
          </span>
        </label>
        <label className="tick"><input name="remember" type="checkbox" /> {t('أبقني مسجّلاً على هذا الجهاز', 'Keep me signed in on this device')}</label>
        {error && <p className="sign-error" id="sign-error" role="alert">{error.text}</p>}
        <button className="solid" disabled={busy}>{busy ? t('يتم الدخول…', 'Signing in…') : t('تسجيل الدخول', 'Sign in')}</button>
        <p className="sign-links"><Link to="/register">{t('أنشئ حساباً', 'Create an account')}</Link> <Link to="/forgot-password">{t('نسيت كلمة المرور؟', 'Forgot your password?')}</Link></p>
      </form>
    </div>
  );
}
