import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { AuthPage } from './AuthPage';
import { NewLink } from './NewLink';
import { useForgotPassword } from './useForgotPassword';
import { PASSWORD_COPY } from './words/password';

export function ForgotPassword() {
  const { forgot, sent } = PASSWORD_COPY[useLang().lang];
  const { head, sentTo, another, link, way } = useForgotPassword();
  return (
    <AuthPage live head={head} title={sentTo ? sent.title : forgot.title} lines={sentTo ? [<>{sent.lineTo[0]}<bdi dir="ltr" className="address">{sentTo}</bdi>{sent.lineTo[1]}</>, sent.help] : [forgot.line]}>
      <NewLink key={sentTo} {...link} />
      <nav className="auth-ways">
        <span>{forgot.remembered} <Link to="/login" state={way}>{forgot.login}</Link></span>
        {sentTo && <span>{sent.wrongAddress} <button type="button" className="link" onClick={another}>{sent.change}</button></span>}
      </nav>
    </AuthPage>
  );
}
