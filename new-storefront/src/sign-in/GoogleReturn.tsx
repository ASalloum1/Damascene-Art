import { useEffect, useEffectEvent, useRef, useState, type SyntheticEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { isSignedIn } from '../lib/customer';
import { useLang } from '../lib/lang';
import { takeGoogleReturn, useWayBack, type GoogleAnswer } from '../lib/places';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { Field } from '../parts/Field';
import { AuthPage } from './AuthPage';
import { finishGoogle, openWithGoogle, type Outcome } from './google';
import { Trouble } from './Trouble';
import { useArrival } from './useArrival';
import { AUTH_COPY } from './words/auth';
import { GOOGLE_COPY } from './words/google';

/** The page that Google sends the customer back to (ADR 0057). It finishes the sign-in and leaves. Two people read something here: staff, whose notice holds a link, and a customer whose account wants its password once. */
export function GoogleReturn() {
  const { t, lang } = useLang();
  const words = GOOGLE_COPY[lang];
  const say = useToast(), go = useNavigate(), arrive = useArrival();
  const { state: way, to } = useWayBack();
  const [staff, setStaff] = useState<string | null>(null);
  // The state stays in memory, so that neither the address, the history nor the storage of the browser holds it.
  const [asks, setAsks] = useState<{ state: string; email: string | null } | null>(null);
  const finished = useRef(false);
  useTitle(t('الدخول عبر Google', 'Sign in with Google'));

  const settle = async ({ user, problem, loginUrl, email }: Outcome) => {
    const leave = (notice?: string | null) => {
      if (notice) say({ kind: notice === 'cancelled' ? 'info' : 'error', text: words.notices[notice] ?? words.notices.failed, lasts: 8000 });
      void go('/login', { replace: true, state: way });
    };
    if (user) { void go(to, { replace: true }); await arrive(user); }
    else if (problem === 'wrong_portal') setStaff(loginUrl ?? '/staff/login');
    else if (problem === 'not_activated') void go('/check-email', { replace: true, state: { ...way, email } });
    // Back to this page after the sign-in, or the same answer in a second tab.
    else if (problem === 'google_sign_in_expired' && await isSignedIn({ checkAgain: true })) leave();
    else leave(problem);
  };
  // The page can change its language, and the session its state, while Google answers.
  const show = useEffectEvent((outcome: Outcome, answer: GoogleAnswer | null) => {
    if (outcome.problem === 'password_needed' && answer && 'state' in answer) setAsks({ state: answer.state, email: outcome.email ?? null });
    else void settle(outcome);
  });
  useEffect(() => {
    if (finished.current) return; // one answer, one sign-in: a second request would say that the first has used it
    finished.current = true;
    const answer = takeGoogleReturn();
    void finishGoogle(answer).then((outcome) => show(outcome, answer));
  }, []);

  if (staff) return <AuthPage live title={words.staff.title} lines={[words.staff.line]}><a className="solid" href={staff}>{words.staff.go}</a><nav className="auth-ways"><Link to="/login" replace state={way}>{words.back}</Link></nav></AuthPage>;
  if (!asks) return <AuthPage live title={words.working} />;
  const { line, linkedLine, title } = words.password;
  return (
    <AuthPage live title={title} lines={[asks.email ? <>{line[0]}<bdi dir="ltr" className="address">{asks.email}</bdi>{line[1]}</> : linkedLine]}>
      <Password email={asks.email} open={(password) => openWithGoogle({ state: asks.state, password })} onDone={settle} />
      <nav className="auth-ways"><Link to="/forgot-password" state={way}>{AUTH_COPY[lang].login.forgotPassword}</Link> <Link to="/login" replace state={way}>{words.back}</Link></nav>
    </AuthPage>
  );
}

// After these the same form can be sent again. Any other problem ends the sign-in.
const AGAIN = new Set(['wrong_password', 'rate_limited', 'network', 'failed']);

/** The password of the account that already has the address, once, before Google opens it. */
function Password({ email, open, onDone }: { email: string | null; open: (password: string) => Promise<Outcome>; onDone: (outcome: Outcome) => void }) {
  const { lang } = useLang();
  const words = AUTH_COPY[lang].login;
  const [password, setPassword] = useState('');
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const focus = () => requestAnimationFrame(() => (form.current?.elements.namedItem('password') as HTMLInputElement | null)?.focus());
  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    setProblem(null); setMissing(!password);
    if (!password) { focus(); return; }
    setBusy(true);
    const outcome = await open(password);
    if (!outcome.problem || !AGAIN.has(outcome.problem)) { onDone(outcome); return; }
    setBusy(false); setProblem(outcome.problem);
    if (outcome.problem === 'wrong_password') focus();
  };
  return (
    <form ref={form} onSubmit={submit} noValidate>
      {email && <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />}{/* tells a password manager whose password this is */}
      <Field label={words.password} name="password" type="password" autoComplete="current-password" value={password} onChange={(event) => { setPassword(event.target.value); setMissing(false); }} error={missing && words.fieldRequired} required />
      <Trouble>{problem && (GOOGLE_COPY[lang].notices[problem] ?? GOOGLE_COPY[lang].notices.failed)}</Trouble>
      <button className="solid" disabled={busy}>{busy ? words.submitting : words.submit}</button>
    </form>
  );
}
