import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { AuthPage } from './AuthPage';
import { NewLink } from './NewLink';
import { useCheckEmail } from './useForgotPassword';
import { ACTIVATION_COPY } from './words/activation';

/** After register, and after sign-in to an account that waits for its link. */
export function CheckEmail() {
  const words = ACTIVATION_COPY[useLang().lang].checkEmail, { email, way } = useCheckEmail();
  return (
    <AuthPage title={words.title} lines={[email ? <>{words.lineTo[0]}<bdi dir="ltr" className="address">{email}</bdi>{words.lineTo[1]}</> : words.line, words.help]}>
      <NewLink email={email} />
      <nav className="auth-ways"><span>{words.ready} <Link to="/login" state={way}>{words.login}</Link></span> <span>{words.wrongAddress} <Link to="/register" state={way}>{words.register}</Link></span></nav>
    </AuthPage>
  );
}
