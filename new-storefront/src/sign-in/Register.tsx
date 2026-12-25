import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { AccountField } from './AccountField';
import { AuthPage } from './AuthPage';
import { GoogleButton } from './GoogleButton';
import { Trouble } from './Trouble';
import { useRegister } from './useRegister';
import { AUTH_COPY } from './words/auth';

export function Register() {
  const words = AUTH_COPY[useLang().lang].register, { form, problem, way } = useRegister();
  return (
    <AuthPage title={words.title} lines={[words.line]}>
      <form onSubmit={form.submit} noValidate>
        <fieldset><legend>{words.groups.you}</legend>
          <div className="two"><AccountField of={form} name="first_name" /><AccountField of={form} name="last_name" /></div>
          <AccountField of={form} name="email" /><AccountField of={form} name="phone" />
        </fieldset>
        <fieldset><legend>{words.groups.password}</legend><div className="two"><AccountField of={form} name="password" /><AccountField of={form} name="password_confirmation" /></div></fieldset>
        <Trouble>{problem}</Trouble>
        <button className="solid" aria-disabled={form.busy}>{form.busy ? words.submitting : words.submit}</button>
      </form>
      <GoogleButton disabled={form.busy} />
      <nav className="auth-ways"><span>{words.haveAccount} <Link to="/login" state={way}>{words.login}</Link></span></nav>
    </AuthPage>
  );
}
