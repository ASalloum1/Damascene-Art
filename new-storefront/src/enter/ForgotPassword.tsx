import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { useForgotPassword } from '../sign-in/useForgotPassword';
import { PASSWORD_COPY } from '../sign-in/words/password';
import { AskLink } from './AskLink';
import { Enter } from './Enter';
import { Envelope } from './Envelope';
import { Posted } from './Posted';

export function ForgotPassword() {
  const { lang, t } = useLang(), { forgot, sent } = PASSWORD_COPY[lang];
  const { sentTo, another, link, head, way } = useForgotPassword();
  const again = <AskLink key={sentTo} {...link} />;
  if (sentTo) {
    return (
      <Enter key="page" head={head} title={sent.title} beside={<Envelope to={sentTo} />} lines={[<>{sent.lineTo[0]}<bdi className="address" dir="ltr">{sentTo}</bdi>{sent.lineTo[1]}</>]}>
        <Posted to={sentTo} help={sent.help} again={again}>
          <span>{sent.wrongAddress} <button type="button" className="link" onClick={another}>{sent.change}</button></span>
          <span>{forgot.remembered} <Link to="/login" state={way}>{forgot.login}</Link></span>
        </Posted>
      </Enter>
    );
  }
  return (
    <Enter key="page" head={head} title={forgot.title} near={0.3} lines={[forgot.line]}>
      {again}
      <nav className="auth-ways" aria-label={t('طرق أخرى', 'Other ways')}><span>{forgot.remembered} <Link to="/login" state={way}>{forgot.login}</Link></span></nav>
    </Enter>
  );
}
