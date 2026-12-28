import { useRef, useState, type RefObject } from 'react';
import { useLocation } from 'react-router';
import { useLang } from '../lib/lang';
import { useWayBack, type WayBack } from '../lib/places';
import { useTitle } from '../lib/title';
import type { LinkOptions } from './useNewLink';
import { ACTIVATION_COPY } from './words/activation';
import { PASSWORD_COPY } from './words/password';

const PATH = '/customers/password-reset-link';

export type Forgetting = {
  /** The address a link was asked for, null before. The words say "if you have an account": the server answers the same for every address. */
  sentTo: string | null;
  /** Back to typing, with that address in the field. */
  another: () => void;
  /** For `useNewLink` or <NewLink>: asks for the link, and again once it was sent. Give it `key={sentTo}`. */
  link: LinkOptions;
  /** For the heading, with `tabIndex={-1}`: it takes the focus when the page says something new. */
  head: RefObject<HTMLHeadingElement | null>;
  way: WayBack;
};
/** A forgotten password. Sets the browser's title. */
export function useForgotPassword(): Forgetting {
  const { lang, t } = useLang(), { forgot, sent } = PASSWORD_COPY[lang];
  const { state: way } = useWayBack(), head = useRef<HTMLHeadingElement>(null);
  const [to, setTo] = useState<{ email: string; sent: boolean } | null>(null);
  useTitle(t('نسيت كلمة المرور', 'Forgot password'));
  // The pressed button disappears. The heading stays, and says what comes next.
  const show = (email: string, done: boolean) => { head.current?.focus(); setTo({ email, sent: done }); };
  const sentTo = to?.sent ? to.email : null;
  return { sentTo, another: () => show(to?.email ?? '', false), link: sentTo ? { path: PATH, words: sent.link, email: sentTo } : { path: PATH, words: forgot.link, start: to?.email, onSent: (email) => show(email, true) }, head, way };
}

/** The page after register, and after sign-in to an account that waits for its link. The address comes in the state of this tab's history, never in the URL; without it the visitor types one. */
export function useCheckEmail(): { email: string | undefined; way: WayBack } {
  const { lang } = useLang(), { state: way } = useWayBack();
  const given = (useLocation().state as { email?: unknown } | null)?.email;
  useTitle(ACTIVATION_COPY[lang].checkEmail.title);
  return { email: typeof given === 'string' && given ? given : undefined, way };
}
