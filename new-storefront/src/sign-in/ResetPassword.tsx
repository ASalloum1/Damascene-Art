import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { errorText } from '../lib/answer';
import { api, ApiError } from '../lib/api';
import { isSignedIn, notifyCustomerChange } from '../lib/customer';
import { useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { AccountField } from './AccountField';
import { AuthPage } from './AuthPage';
import { useAddressToken } from './EmailedLink';
import { Trouble } from './Trouble';
import { useAccountForm } from './useAccountForm';
import { PASSWORD_COPY } from './words/password';

const FIELDS = ['password', 'password_confirmation'] as const;

/** The page behind the emailed password link, /reset-password#<token> (ADR 0055). Opening it changes nothing. */
export function ResetPassword() {
  const token = useAddressToken();
  return <NewPassword key={token} token={token} />;
}

function NewPassword({ token }: { token: string }) {
  const { lang } = useLang();
  const { reset, over } = PASSWORD_COPY[lang];
  const say = useToast(), go = useNavigate();
  const head = useRef<HTMLHeadingElement>(null);
  const [dead, setDead] = useState(!token); // an hour passed, it was used, or a newer link replaced it
  useTitle(reset.title);

  useEffect(() => {
    if (!token) return;
    let here = true;
    api('/customers/password-reset/check', { method: 'POST', body: { token }, guest: true }).catch((error) => {
      if (here && error instanceof ApiError && error.status === 410) setDead(true); // any other failure: the form stays, saving asks again and says it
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
      void go('/login', { replace: true });
    },
    onRefused: (error) => {
      if (error.status !== 410) return false;
      head.current?.focus(); // the pressed button disappears; the heading stays, and says what happened
      setDead(true);
      return true;
    },
  });
  if (dead) return <AuthPage live head={head} title={over.title} lines={[over.line]}><Link className="solid" to="/forgot-password">{over.askAgain}</Link></AuthPage>;
  const { errors } = PASSWORD_COPY.ar.reset, english = PASSWORD_COPY.en.reset.errors;
  return (
    <AuthPage live head={head} title={reset.title} lines={[reset.line]}>
      <form onSubmit={form.submit} noValidate>
        <AccountField of={form} name="password" /><AccountField of={form} name="password_confirmation" />
        <Trouble>{form.failure !== null && (form.failure === 'fields' ? reset.errors.fields : errorText(form.failure, lang, { fallback: [errors.failed, english.failed] }))}</Trouble>
        <button className="solid" disabled={form.busy}>{form.busy ? reset.saving : reset.save}</button>
      </form>
    </AuthPage>
  );
}
