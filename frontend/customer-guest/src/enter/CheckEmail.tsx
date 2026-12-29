import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { useCheckEmail } from '../sign-in/useForgotPassword';
import { ACTIVATION_COPY } from '../sign-in/words/activation';
import { AskLink } from './AskLink';
import { Enter } from './Enter';
import { Envelope } from './Envelope';
import { Posted } from './Posted';

export function CheckEmail() {
  const { lang } = useLang(), words = ACTIVATION_COPY[lang].checkEmail;
  const { email, way } = useCheckEmail();
  return (
    <Enter title={words.title} beside={<Envelope to={email} />} lines={[email ? <>{words.lineTo[0]}<bdi className="address" dir="ltr">{email}</bdi>{words.lineTo[1]}</> : words.line]}>
      <Posted to={email} help={words.help} again={<AskLink email={email} />}>
        <span>{words.wrongAddress} <Link to="/register" state={way}>{words.register}</Link></span>
        <span>{words.ready} <Link to="/login" state={way}>{words.login}</Link></span>
      </Posted>
    </Enter>
  );
}
