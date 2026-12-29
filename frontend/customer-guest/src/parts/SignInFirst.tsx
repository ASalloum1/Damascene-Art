import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { GUEST_WORDS } from '../account/words/guest';
import { useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import '../styles/sign-in-first.css';
import { Help } from './Help';

/** For `<Private guest={…}>`: a page that belongs to a customer says why it asks for signing in, and they come back to the same address. Signing in takes its place in the history: Back never asks somebody who has just signed in. */
export function SignInFirst({ title, children }: { title: string; children: ReactNode }) {
  const { lang } = useLang();
  const { pathname, search } = useLocation(), way = { from: `${pathname}${search}` }, words = GUEST_WORDS[lang];
  useTitle(title);
  return (
    <div className="easy">
      <div className="sf">
        <h1>{title}</h1>
        <p>{children}</p>
        <Link className="solid" to="/login" replace state={way}>{words.signIn}</Link>
        <Link className="link" to="/register" replace state={way}>{words.register}</Link>
      </div>
      <Help />
    </div>
  );
}
