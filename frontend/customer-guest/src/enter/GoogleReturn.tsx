import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { Field } from '../parts/Field';
import { Trouble } from '../sign-in/Trouble';
import { useGoogleReturn } from '../sign-in/useGoogleReturn';
import { AUTH_COPY } from '../sign-in/words/auth';
import { GOOGLE_COPY } from '../sign-in/words/google';
import { Enter } from './Enter';

export function GoogleReturn() {
  const { t, lang } = useLang(), words = GOOGLE_COPY[lang], login = AUTH_COPY[lang].login;
  const { step, staffAddress, email, password: { form, submit, value, type, problem, failure, busy }, way } = useGoogleReturn();
  const back = <Link to="/login" state={way}>{words.back}</Link>;
  if (step === 'working') return <Enter key="page" live title={words.working} near={0.8} answers />;
  if (step === 'staff') return <Enter key="page" live title={words.staff.title} lines={[words.staff.line]} answers><a className="solid" href={staffAddress}>{words.staff.go}</a><nav className="auth-ways" aria-label={t('طرق أخرى', 'Other ways')}>{back}</nav></Enter>;
  return (
    <Enter key="page" live title={words.password.title} near={0.8} lines={[email ? <>{words.password.line[0]}<bdi className="address" dir="ltr">{email}</bdi>{words.password.line[1]}</> : words.password.linkedLine]}>
      <form ref={form} onSubmit={submit} noValidate>
        {email && <input name="username" autoComplete="username" value={email} readOnly hidden />}
        <Field label={login.password} name="password" type="password" autoComplete="current-password" value={value} onChange={type} readOnly={busy} error={problem} required />
        <Trouble>{failure}</Trouble>
        <button className="solid" aria-disabled={busy || undefined}>{busy ? login.submitting : login.submit}</button>
      </form>
      <nav className="auth-ways" aria-label={t('طرق أخرى', 'Other ways')}><Link to="/forgot-password" state={way}>{login.forgotPassword}</Link>{back}</nav>
    </Enter>
  );
}
