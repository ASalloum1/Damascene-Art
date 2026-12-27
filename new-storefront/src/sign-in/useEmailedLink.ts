import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { errorText } from '../lib/answer';
import { api, ApiError } from '../lib/api';
import { checkCustomerSession, isSignedIn, notifyCustomerChange } from '../lib/customer';
import { useLang } from '../lib/lang';
import { keptWay } from '../lib/places';
import { useSignOut } from '../lib/sign-out';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { ACTIVATION_COPY } from './words/activation';
import { CONFIRM_EMAIL_COPY } from './words/confirm-email';

/** The token of an emailed link such as /activate#<token>. The part after # never reaches a server log or the Referer header (ADR 0055). Another link opened in this tab starts over: give the token as `key` too. */
export const useAddressToken = () => useLocation().hash.slice(1);

export type EmailedLink<Answer extends string> = {
  state: 'working' | 'failed' | Answer;
  /** What happened, and what to do. `line` is null while it works. */
  title: string; line: string | null;
  /** Only after 'failed': sends it again. */
  again: (() => void) | null;
  /** For the heading, with `tabIndex={-1}`: it takes the focus when `again` goes away. */
  head: RefObject<HTMLHeadingElement | null>;
};
type Said = { title: string; line?: string };
type Options<Answer extends string> = { path: string; words: Record<'working' | 'failed' | Answer, Said>; answers: readonly Answer[]; done: string; onDone: (signedIn: boolean) => void };

/** A one-time link. Loading the address changes nothing: the page itself sends the token, once, then says how it went. */
function useEmailedLink<Answer extends string>(token: string, { path, words, answers, done, onDone }: Options<Answer | 'link_invalid'>): EmailedLink<Answer | 'link_invalid'> {
  const { lang } = useLang();
  const [state, setState] = useState<'working' | 'failed' | Answer | 'link_invalid'>(token ? 'working' : 'link_invalid');
  const [error, setError] = useState<unknown>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const sent = useRef(false), shown = useRef(false), latest = useRef({ answers, onDone });
  useEffect(() => { latest.current = { answers, onDone }; });

  const send = useCallback(async () => {
    let answer: string | null, failure: unknown = null;
    try { answer = (await api<{ data?: { status?: string } }>(path, { method: 'POST', body: { token }, guest: true })).data?.status ?? null; } catch (problem) { failure = problem; answer = problem instanceof ApiError ? problem.code : null; }
    const signedIn = answer === done && await isSignedIn();
    if (!shown.current) return; // the visitor went elsewhere meanwhile: leave them there
    const stays = latest.current.answers.find((one) => one === answer);
    if (answer === done) latest.current.onDone(signedIn);
    else if (stays) setState(stays);
    else { console.error(`useEmailedLink.send: ${path} did not work`, { status: failure instanceof ApiError ? failure.status : 0 }); setError(failure); setState('failed'); }
  }, [path, token, done]);
  useEffect(() => {
    shown.current = true;
    // A second request for the same link would answer that it was used instead of the first one's result.
    if (token && !sent.current) { sent.current = true; void send(); }
    return () => { shown.current = false; };
  }, [send, token]);

  const { title, line } = words[state];
  return { state, title, line: state === 'failed' ? errorText(error, lang) : line ?? null, again: state === 'failed' ? () => { head.current?.focus(); setState('working'); void send(); } : null, head };
}

/** The link that activates an account. When it worked, the sign-in page opens and says so. Sets the browser's title. */
export function useActivation(token: string) {
  const { t, lang } = useLang(), words = ACTIVATION_COPY[lang].activate, say = useToast(), go = useNavigate();
  useTitle(t('تفعيل الحساب', 'Activate your account'));
  return useEmailedLink<'already_active' | 'link_expired' | 'link_invalid'>(token, {
    path: '/customers/activation', words, answers: ['already_active', 'link_expired', 'link_invalid'], done: 'activated',
    onDone: (signedIn) => { say({ kind: 'done', text: signedIn ? words.activatedElsewhere : words.activated, lasts: 8000 }); void go('/login', { replace: true, state: signedIn ? null : keptWay() }); },
  });
}

/** The link sent to a customer's new email. It works signed out and in the account's own session; `signOut` is for 'other_account'. Sets the browser's title. */
export function useEmailConfirmation(token: string) {
  const { t, lang } = useLang(), words = CONFIRM_EMAIL_COPY[lang], say = useToast(), go = useNavigate(), signOut = useSignOut();
  useTitle(t('تأكيد البريد الجديد', 'Confirm your new email'));
  const link = useEmailedLink<'already_confirmed' | 'link_expired' | 'link_invalid' | 'other_account' | 'email_taken'>(token, {
    path: '/customers/email-confirmation', words, answers: ['already_confirmed', 'link_expired', 'link_invalid', 'other_account', 'email_taken'], done: 'confirmed',
    onDone: () => {
      say({ kind: 'done', text: words.confirmed, lasts: 8000 });
      void checkCustomerSession(); // an account page open in this browser shows the new email
      notifyCustomerChange();
      void go('/login', { replace: true }); // which opens the account when this browser is signed in
    },
  });
  return { ...link, signOut: () => void signOut() };
}
