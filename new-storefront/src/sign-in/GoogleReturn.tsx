import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { Field } from '../parts/Field';
import { AuthPage } from './AuthPage';
import { Trouble } from './Trouble';
import { useGoogleReturn } from './useGoogleReturn';
import { AUTH_COPY } from './words/auth';
import { GOOGLE_COPY } from './words/google';

/** Two people read something here: staff, whose notice holds a link, and a customer whose account wants its password once. */
export function GoogleReturn() {
  const { lang } = useLang(), words = GOOGLE_COPY[lang], login = AUTH_COPY[lang].login;
  const { step, staffAddress, email, password: { form, ...password }, way } = useGoogleReturn();
  if (step === 'staff') return <AuthPage live title={words.staff.title} lines={[words.staff.line]}><a className="solid" href={staffAddress}>{words.staff.go}</a><nav className="auth-ways"><Link to="/login" replace state={way}>{words.back}</Link></nav></AuthPage>;
  if (step === 'working') return <AuthPage live title={words.working} />;
  const { line, linkedLine, title } = words.password;
  return (
    <AuthPage live title={title} lines={[email ? <>{line[0]}<bdi dir="ltr" className="address">{email}</bdi>{line[1]}</> : linkedLine]}>
      <form ref={form} onSubmit={password.submit} noValidate>
        {email && <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />}{/* tells a password manager whose password this is */}
        <Field label={login.password} name="password" type="password" autoComplete="current-password" value={password.value} onChange={password.type} error={password.problem} required />
        <Trouble>{password.failure}</Trouble>
        <button className="solid" aria-disabled={password.busy}>{password.busy ? login.submitting : login.submit}</button>
      </form>
      <nav className="auth-ways"><Link to="/forgot-password" state={way}>{login.forgotPassword}</Link> <Link to="/login" replace state={way}>{words.back}</Link></nav>
    </AuthPage>
  );
}
