import { useEffect, useRef, useState, type RefObject } from 'react';
import { useNavigate } from 'react-router';
import { errorText } from '../lib/answer';
import { api, ApiError } from '../lib/api';
import { isSignedIn, notifyCustomerChange } from '../lib/customer';
import { useLang } from '../lib/lang';
import { keptWay } from '../lib/places';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { useAccountForm, type AccountField, type AccountForm } from './useAccountForm';
import { PASSWORD_COPY } from './words/password';

const FIELDS = ['password', 'password_confirmation'] as const satisfies readonly AccountField[];

export type NewPassword = {
  /** The link does not work any more, or there was none: nothing can be typed, only a new link asked for. */
  over: boolean;
  form: AccountForm;
  /** Why the password was not saved, or that a field is wrong. */
  problem: string | null;
  /** For the heading, with `tabIndex={-1}`: it takes the focus when the form goes away. */
  head: RefObject<HTMLHeadingElement | null>;
};
/** The page behind the emailed password link, /reset-password#<token> (ADR 0055). Opening it changes nothing. Mount it anew for another token. Sets the browser's title. */
export function useNewPassword(token: string): NewPassword {
  const { lang } = useLang(), { reset } = PASSWORD_COPY[lang], say = useToast(), go = useNavigate();
  const head = useRef<HTMLHeadingElement>(null);
  const [over, setOver] = useState(!token); // an hour passed, it was used, or a newer link replaced it
  useTitle(reset.title);

  useEffect(() => {
    if (!token) return;
    let here = true;
    api('/customers/password-reset/check', { method: 'POST', body: { token }, guest: true }).catch((error) => {
      if (here && error instanceof ApiError && error.status === 410) setOver(true); // any other failure: the form stays, saving asks again and says it
    });
    return () => { here = false; };
  }, [token]);

  const form = useAccountForm(FIELDS, {
    send: (values) => api('/customers/password-reset', { method: 'POST', body: { token, ...values }, guest: true }),
    onSaved: async () => {
      // The server ended every session of this account. A visitor who is still signed in is in another one.
      const elsewhere = await isSignedIn({ checkAgain: true });
      notifyCustomerChange();
      say({ kind: 'done', text: elsewhere ? reset.savedElsewhere : reset.saved, lasts: 8000 });
      void go('/login', { replace: true, state: elsewhere ? null : keptWay() });
    },
    onRefused: (error) => {
      if (error.status !== 410) return false;
      head.current?.focus(); // the pressed button disappears; the heading stays, and says what happened
      setOver(true);
      return true;
    },
  });
  return { over, form, head, problem: form.failure === null ? null : form.failure === 'fields' ? reset.errors.fields : errorText(form.failure, lang, { fallback: [PASSWORD_COPY.ar.reset.errors.failed, PASSWORD_COPY.en.reset.errors.failed] }) };
}
