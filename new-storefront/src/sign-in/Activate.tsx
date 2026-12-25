import { Link, useNavigate } from 'react-router';
import { useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { EmailedLink } from './EmailedLink';
import { NewLink } from './NewLink';
import { ACTIVATION_COPY } from './words/activation';

export function Activate() {
  const { t, lang } = useLang();
  const words = ACTIVATION_COPY[lang].activate;
  const say = useToast(), go = useNavigate();
  useTitle(t('تفعيل الحساب', 'Activate your account'));
  return (
    <EmailedLink path="/customers/activation" words={words} retry={words.retry} done="activated"
      onDone={(signedIn) => { say({ kind: 'done', text: signedIn ? words.activatedElsewhere : words.activated, lasts: 8000 }); void go('/login', { replace: true }); }}
      answers={{ already_active: <Link className="solid" to="/login">{words.login}</Link>, link_expired: <NewLink />, link_invalid: <NewLink /> }} />
  );
}
