import { useEffect, useEffectEvent, useRef, useState, type ChangeEvent, type RefObject, type SyntheticEvent } from 'react';
import { useNavigate } from 'react-router';
import { isSignedIn } from '../lib/customer';
import { useLang } from '../lib/lang';
import { keepWay, takeGoogleReturn, useWayBack, type GoogleAnswer, type WayBack } from '../lib/places';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { finishGoogle, openWithGoogle, type Outcome } from './google';
import { useArrival } from './useArrival';
import { AUTH_COPY } from './words/auth';
import { GOOGLE_COPY } from './words/google';

export type GoogleReturning = {
  /**
   * 'working' until the page leaves by itself, which is nearly always. 'staff': the account belongs to the staff, whose own sign-in is at
   * `staffAddress`. 'password': an account here already has this address, or is linked to this Google account; its password is asked for once.
   */
  step: 'working' | 'staff' | 'password';
  staffAddress: string;
  /** With 'password': the account's address, or null when Google names another one than the account. */
  email: string | null;
  password: {
    form: RefObject<HTMLFormElement | null>; submit: (event: SyntheticEvent) => void;
    value: string; type: (event: ChangeEvent<HTMLInputElement>) => void;
    /** What is wrong with the field, and why the form did not work. */
    problem: string | null; failure: string | null; busy: boolean;
  };
  way: WayBack;
};

// After these the same form can be sent again. Any other problem ends the sign-in.
const AGAIN = new Set(['wrong_password', 'rate_limited', 'network', 'failed']);

/** The page that Google sends the customer back to (ADR 0057). It finishes the sign-in and leaves. Sets the browser's title. */
export function useGoogleReturn(): GoogleReturning {
  const { t, lang } = useLang(), words = GOOGLE_COPY[lang];
  const say = useToast(), go = useNavigate(), arrive = useArrival();
  const { state: way, to } = useWayBack();
  const [staff, setStaff] = useState<string | null>(null);
  // The state stays in memory, so that neither the address, the history nor the storage of the browser holds it.
  const [asks, setAsks] = useState<{ state: string; email: string | null } | null>(null);
  const [password, setPassword] = useState(''), [missing, setMissing] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null);
  const finished = useRef(false), form = useRef<HTMLFormElement>(null);
  useTitle(t('الدخول عبر Google', 'Sign in with Google'));

  const settle = async ({ user, problem: why, loginUrl, email }: Outcome) => {
    const leave = (notice?: string | null) => {
      if (notice) say({ kind: notice === 'cancelled' ? 'info' : 'error', text: words.notices[notice] ?? words.notices.failed, lasts: 8000 });
      void go('/login', { replace: true, state: way });
    };
    if (user) { void go(to, { replace: true }); await arrive(user); }
    else if (why === 'wrong_portal') setStaff(loginUrl ?? '/staff/login');
    else if (why === 'not_activated') { keepWay(way); void go('/check-email', { replace: true, state: { ...way, email } }); }
    // Back to this page after the sign-in, or the same answer in a second tab.
    else if (why === 'google_sign_in_expired' && await isSignedIn({ checkAgain: true })) leave();
    else leave(why);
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

  const focus = () => requestAnimationFrame(() => (form.current?.elements.namedItem('password') as HTMLInputElement | null)?.focus());
  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (busy || !asks) return;
    setProblem(null); setMissing(!password);
    if (!password) { focus(); return; }
    setBusy(true);
    const outcome = await openWithGoogle({ state: asks.state, password });
    if (!outcome.problem || !AGAIN.has(outcome.problem)) { void settle(outcome); return; }
    setBusy(false); setProblem(outcome.problem);
    if (outcome.problem === 'wrong_password') focus();
  };
  return {
    step: staff ? 'staff' : asks ? 'password' : 'working', staffAddress: staff ?? '/staff/login', email: asks?.email ?? null, way,
    password: { form, submit: (event) => void submit(event), value: password, type: (event) => { setPassword(event.target.value); setMissing(false); }, problem: missing ? AUTH_COPY[lang].login.fieldRequired : null, failure: problem && (words.notices[problem] ?? words.notices.failed), busy },
  };
}
