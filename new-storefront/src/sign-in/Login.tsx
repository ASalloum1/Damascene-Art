import { useRef, useState, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import { useSessionEnded } from '../edges/useSessionCheck';
import { api, ApiError } from '../lib/api';
import { checkCustomerSession } from '../lib/customer';
import { useLang } from '../lib/lang';
import { useWayBack } from '../lib/places';
import type { User } from '../lib/session';
import { useTitle } from '../lib/title';
import { Field } from '../parts/Field';
import { WantedProduct } from '../parts/WantedProduct';
import { AuthPage } from './AuthPage';
import { GoogleButton } from './GoogleButton';
import { NewLink } from './NewLink';
import { Trouble } from './Trouble';
import { useArrival } from './useArrival';
import { ACTIVATION_COPY } from './words/activation';
import { AUTH_COPY, requiredForHint } from './words/auth';

type Refusal = Exclude<keyof typeof AUTH_COPY.ar.login.errors, 'empty'>;
const refusalOf = (error: unknown): Refusal => {
  if (!(error instanceof ApiError)) return 'network';
  if (error.code === 'wrong_portal' || error.code === 'not_activated') return error.code;
  return error.code === 'account_disabled' ? 'disabled' : error.status === 401 ? 'invalid' : 'failed';
};

export function Login() {
  const { t, lang } = useLang();
  const words = AUTH_COPY[lang].login;
  const { from, state: way, add } = useWayBack();
  const arrive = useArrival(), ended = useSessionEnded();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [missing, setMissing] = useState({ email: false, password: false });
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{ why: Refusal; email: string } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  useTitle(words.title);

  const send = async (event: SyntheticEvent) => {
    event.preventDefault();
    const without = { email: !email.trim(), password: !password };
    const focus = (name: 'email' | 'password') => (form.current?.elements.namedItem(name) as HTMLInputElement | null)?.focus();
    setMissing(without); setRefusal(null);
    if (without.email || without.password) { focus(without.email ? 'email' : 'password'); return; }
    setBusy(true);
    try {
      const { data } = await api<{ data: { user: User } }>('/customers/login', { method: 'POST', body: { email, password, remember }, guest: true });
      await arrive(data.user);
    } catch (error) {
      const why = refusalOf(error);
      if (error instanceof ApiError && error.code === 'already_authenticated') void checkCustomerSession();
      if (why === 'network' || why === 'failed') console.error('Login.send: sign-in did not work', { status: error instanceof ApiError ? error.status : 0 });
      setRefusal({ why, email }); setBusy(false);
      if (why === 'invalid') requestAnimationFrame(() => focus('password'));
    }
  };

  return (
    <AuthPage title={words.title} lines={ended ? [ended] : add ? [] : [requiredForHint(from ?? null, lang) ?? AUTH_COPY[lang].loginLine]}>
      <WantedProduct />
      <form ref={form} onSubmit={send} noValidate>
        <Field label={words.email} name="email" type="email" autoComplete="email" placeholder="email@example.com" value={email} onChange={(event) => { setEmail(event.target.value); setMissing((was) => ({ ...was, email: false })); }} error={missing.email && words.fieldRequired} required />
        <Field label={words.password} name="password" type="password" autoComplete="current-password" value={password} onChange={(event) => { setPassword(event.target.value); setMissing((was) => ({ ...was, password: false })); }} error={missing.password && words.fieldRequired} required />
        <label className="tick"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /> <span>{words.remember} <small>{words.rememberHint}</small></span></label>
        <Trouble>{refusal && <>{words.errors[refusal.why]} {refusal.why === 'wrong_portal' && <a href="/staff/login">{words.staff}</a>}</>}</Trouble>
        <button className="solid" disabled={busy}>{busy ? words.submitting : words.submit}</button>
      </form>
      {/* Always there, so that a screen reader announces the button when it appears. */}
      <div role="status" aria-atomic="false">{refusal?.why === 'not_activated' && <div className="auth-link"><p>{ACTIVATION_COPY[lang].newLink.afterSignIn}</p><NewLink email={refusal.email} /></div>}</div>
      <GoogleButton remember={remember} disabled={busy} />
      <nav className="auth-ways" aria-label={t('طرق أخرى', 'Other ways')}>
        <Link to="/forgot-password" state={way}>{words.forgotPassword}</Link>
        <span>{words.noAccount} <Link to="/register" state={way}>{words.register}</Link></span>
        <span>{words.staffLine} <a href="/staff/login">{words.staff}</a></span>
      </nav>
    </AuthPage>
  );
}
