import { Link, useLocation } from 'react-router';
import { useLang } from '../lib/lang';
import { useWayBack } from '../lib/places';
import { useTitle } from '../lib/title';
import { AuthPage } from './AuthPage';
import { NewLink } from './NewLink';
import { ACTIVATION_COPY } from './words/activation';

/** After register, and after sign-in to an account that waits for its link. The address comes in the state of this tab's history, never in the URL; without it the visitor types one. */
export function CheckEmail() {
  const { lang } = useLang();
  const words = ACTIVATION_COPY[lang].checkEmail;
  const { state: way } = useWayBack();
  const given = (useLocation().state as { email?: unknown } | null)?.email, email = typeof given === 'string' && given ? given : undefined;
  useTitle(words.title);
  return (
    <AuthPage title={words.title} lines={[email ? <>{words.lineTo[0]}<bdi dir="ltr" className="address">{email}</bdi>{words.lineTo[1]}</> : words.line, words.help]}>
      <NewLink email={email} />
      <nav className="auth-ways"><span>{words.ready} <Link to="/login" state={way}>{words.login}</Link></span> <span>{words.wrongAddress} <Link to="/register" state={way}>{words.register}</Link></span></nav>
    </AuthPage>
  );
}
