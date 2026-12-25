import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { errorText } from '../lib/answer';
import { api, ApiError } from '../lib/api';
import { isSignedIn } from '../lib/customer';
import { useLang } from '../lib/lang';
import { AuthPage } from './AuthPage';

type Words = { title: string; line?: string };
type Props = {
  path: string; words: Record<'working' | 'failed', Words> & Record<string, Words | string>; retry: string;
  /** The server's answers that stay on this page, with what the page offers after each. */
  answers: Record<string, ReactNode>;
  /** The answer that is a success: the page leaves. */
  done: string; onDone: (signedIn: boolean) => void;
};

/** The token of an emailed link such as /activate#<token>. The part after # never reaches a server log or the Referer header (ADR 0055). */
export const useAddressToken = () => useLocation().hash.slice(1);

/** The page behind an emailed one-time link. Loading the address changes nothing: the page itself sends the token, once, then says how it went. */
export function EmailedLink(props: Props) {
  const token = useAddressToken();
  return <Opened key={token} token={token} {...props} />; // another link opened in this tab starts over
}

function Opened({ token, path, words, retry, answers, done, onDone }: Props & { token: string }) {
  const { lang } = useLang();
  const [state, setState] = useState(token ? 'working' : 'link_invalid');
  const [error, setError] = useState<unknown>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const sent = useRef(false), shown = useRef(false), latest = useRef({ answers, onDone });
  useEffect(() => { latest.current = { answers, onDone }; });

  const send = useCallback(async () => {
    let answer: string | null, failure: unknown = null;
    try { answer = (await api<{ data?: { status?: string } }>(path, { method: 'POST', body: { token }, guest: true })).data?.status ?? null; } catch (problem) { failure = problem; answer = problem instanceof ApiError ? problem.code : null; }
    const signedIn = answer === done && await isSignedIn();
    if (!shown.current) return; // the visitor went elsewhere meanwhile: leave them there
    if (answer === done) latest.current.onDone(signedIn);
    else if (answer && answer in latest.current.answers) setState(answer);
    else { console.error(`EmailedLink.send: ${path} did not work`, { status: failure instanceof ApiError ? failure.status : 0 }); setError(failure); setState('failed'); }
  }, [path, token, done]);
  useEffect(() => {
    shown.current = true;
    // A second request for the same link would answer that it was used instead of the first one's result.
    if (token && !sent.current) { sent.current = true; void send(); }
    return () => { shown.current = false; };
  }, [send, token]);

  const say = words[state] as Words;
  return (
    <AuthPage live head={head} title={say.title} lines={[state === 'failed' ? errorText(error, lang) : say.line]}>
      {/* The pressed button disappears. The heading stays, and says how it went. */}
      {state === 'failed' ? <button className="solid" onClick={() => { head.current?.focus(); setState('working'); void send(); }}>{retry}</button> : answers[state]}
    </AuthPage>
  );
}
