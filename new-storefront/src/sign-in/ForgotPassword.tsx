import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { useWayBack } from '../lib/places';
import { useTitle } from '../lib/title';
import { AuthPage } from './AuthPage';
import { NewLink } from './NewLink';
import { PASSWORD_COPY } from './words/password';

const PATH = '/customers/password-reset-link';

/** Every address gets the same answer, so the page says what happens "if you have an account". */
export function ForgotPassword() {
  const { t, lang } = useLang();
  const { forgot, sent } = PASSWORD_COPY[lang];
  const { state: way } = useWayBack();
  const head = useRef<HTMLHeadingElement>(null);
  const [to, setTo] = useState<string | null>(null);
  useTitle(t('نسيت كلمة المرور', 'Forgot password'));
  // The pressed button disappears. The heading stays, and says what comes next.
  const show = (email: string | null) => { head.current?.focus(); setTo(email); };
  return (
    <AuthPage live head={head} title={to ? sent.title : forgot.title} lines={to ? [<>{sent.lineTo[0]}<bdi dir="ltr" className="address">{to}</bdi>{sent.lineTo[1]}</>, sent.help] : [forgot.line]}>
      {to ? <NewLink path={PATH} words={sent.link} email={to} /> : <NewLink path={PATH} words={forgot.link} onSent={show} />}
      <nav className="auth-ways">
        <span>{forgot.remembered} <Link to="/login" state={way}>{forgot.login}</Link></span>
        {to && <span>{sent.wrongAddress} <button type="button" className="link" onClick={() => show(null)}>{sent.change}</button></span>}
      </nav>
    </AuthPage>
  );
}
