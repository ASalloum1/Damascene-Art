import { Link, useNavigate } from 'react-router';
import { api } from '../lib/api';
import { errorText } from '../lib/answer';
import { useLang } from '../lib/lang';
import { useWayBack } from '../lib/places';
import { useTitle } from '../lib/title';
import { AccountField } from './AccountField';
import { AuthPage } from './AuthPage';
import { GoogleButton } from './GoogleButton';
import { Trouble } from './Trouble';
import { useAccountForm } from './useAccountForm';
import { AUTH_COPY } from './words/auth';

const FIELDS = ['first_name', 'last_name', 'email', 'phone', 'password', 'password_confirmation'] as const;

/** The server answers the same for an address that already has an account, so the next page is the same too (ADR 0055). */
export function Register() {
  const { lang } = useLang();
  const words = AUTH_COPY[lang].register;
  const { state: way } = useWayBack();
  const go = useNavigate();
  useTitle(words.title);
  const form = useAccountForm(FIELDS, {
    send: ({ password, password_confirmation, ...rest }) => {
      const person = Object.fromEntries(Object.entries(rest).map(([field, value]) => [field, value.trim()]));
      return api('/customers/register', { method: 'POST', guest: true, body: { name: `${person.first_name} ${person.last_name}`, ...person, password, password_confirmation } });
    },
    onSaved: (values) => void go('/check-email', { state: { ...way, email: values.email!.trim() } }),
  });
  return (
    <AuthPage title={words.title} lines={[words.line]}>
      <form onSubmit={form.submit} noValidate>
        <fieldset><legend>{words.groups.you}</legend>
          <div className="two"><AccountField of={form} name="first_name" /><AccountField of={form} name="last_name" /></div>
          <AccountField of={form} name="email" /><AccountField of={form} name="phone" />
        </fieldset>
        <fieldset><legend>{words.groups.password}</legend><div className="two"><AccountField of={form} name="password" /><AccountField of={form} name="password_confirmation" /></div></fieldset>
        <Trouble>{form.failure !== null && (form.failure === 'fields' ? words.errors.fields : errorText(form.failure, lang, { byStatus: { 429: [AUTH_COPY.ar.register.errors.rate_limited, AUTH_COPY.en.register.errors.rate_limited] }, fallback: [AUTH_COPY.ar.register.errors.failed, AUTH_COPY.en.register.errors.failed] }))}</Trouble>
        <button className="solid" disabled={form.busy}>{form.busy ? words.submitting : words.submit}</button>
      </form>
      <GoogleButton disabled={form.busy} />
      <nav className="auth-ways"><span>{words.haveAccount} <Link to="/login" state={way}>{words.login}</Link></span></nav>
    </AuthPage>
  );
}
