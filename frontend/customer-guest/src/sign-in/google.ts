import { useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { rememberPageBeforeGoogle, useWayBack, type GoogleAnswer } from '../lib/places';
import { useLoad } from '../lib/load';
import type { User } from '../lib/session';

// Sign-in with Google (ADR 0057). Neither the code, the state nor a password is ever logged.
/**
 * How a step went: the customer, or a `problem`. It is a code of the server, a notice of words/google.ts, 'wrong_portal'
 * with the staff's `loginUrl`, 'not_activated' with the account's `email`, 'password_needed' with it (or with null when
 * Google names another one), or null when this visit brought no answer of Google.
 */
export type Outcome = { user?: User; problem?: string | null; email?: string | null; loginUrl?: string; url?: string };

async function post<T>(path: string, body: unknown): Promise<{ data?: T } & Outcome> {
  try {
    return { data: (await api<{ data: T }>(path, { method: 'POST', body, guest: true })).data };
  } catch (error) {
    const refused = error instanceof ApiError ? error : null;
    console.error(`google.post: ${path} was refused`, { status: refused?.status ?? 0 });
    if (!refused) return { problem: 'network' };
    const { email, login_url, url } = refused.body as { email?: string | null; login_url?: string; url?: string };
    return { problem: refused.status === 429 ? 'rate_limited' : refused.code ?? 'failed', email, loginUrl: login_url, url };
  }
}

/** Opens the account. After 'password_needed' it is asked again with the account's password: the state works until its time is over. */
export async function openWithGoogle(proof: { state: string; password?: string }): Promise<Outcome> {
  const { data, ...refused } = await post<{ user?: User }>('/customers/google/login', proof);
  return data?.user ? { user: data.user } : { problem: 'failed', ...refused };
}

/** The first request waits for Google and opens nothing; the second opens the account. */
export async function finishGoogle(answer: GoogleAnswer | null): Promise<Outcome> {
  if (!answer) return { problem: null };
  if ('problem' in answer) return { problem: answer.problem };
  const verified = await post('/customers/google/verify', answer);
  return verified.problem ? verified : openWithGoogle({ state: answer.state });
}

const options = () => api<{ data: { google?: boolean } }>('/customers/sign-in-options', { guest: true }).then((answer) => ({ google: answer.data.google === true }));
// The problems of the first step that the customer reads by name. Any other one is only a failure.
const NAMED = new Set(['wrong_address', 'google_sign_in_off', 'rate_limited', 'network']);

/** Whether the shop offers Google, and the way to it. `error.url` is the shop's own address when this page is open at another one. */
export function useGoogle(remember: boolean) {
  const available = useLoad('sign-in-options', options, 5 * 60_000).data?.google === true;
  const { state: way } = useWayBack();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: string; url?: string } | null>(null);
  useEffect(() => {
    // Back from Google's page, the browser can show this one as it was left: still busy.
    const shown = (event: PageTransitionEvent) => { if (event.persisted) setBusy(false); };
    window.addEventListener('pageshow', shown);
    return () => window.removeEventListener('pageshow', shown);
  }, []);
  const start = async () => {
    // A site on the customer's own computer still answers without internet, and would send them to a page that cannot open.
    if (!navigator.onLine) { setError({ code: 'google_unavailable' }); return; }
    setError(null); setBusy(true);
    const { data, problem, url } = await post<{ url?: string }>('/customers/google/start', { remember });
    if (data?.url) { rememberPageBeforeGoogle(way); window.location.assign(data.url); return; } // busy until the browser has left
    setError({ code: problem && NAMED.has(problem) ? problem : 'failed', url });
    setBusy(false);
  };
  return { available, busy, error, start };
}
