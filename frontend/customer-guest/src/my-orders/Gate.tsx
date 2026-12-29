import { Link, useLocation } from 'react-router';
import { useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import { Help } from '../parts/Help';
import { Private } from '../parts/Private';
import '../styles/my-orders.css';
import { WORDS } from './words';

/** The orders of a customer are behind sign-in: this says why, and brings them back to the same address. */
function Guest() {
  const { t, lang } = useLang();
  const { pathname, search } = useLocation(), way = { from: `${pathname}${search}` };
  useTitle(WORDS[lang].title);
  return (
    <div className="easy">
      <div className="mo-alone">
        <h1>{WORDS[lang].title}</h1>
        <p>{t('طلباتك محفوظة في حسابك. سجّل الدخول لترى أين وصل كل طلب، ثم تعود إلى هذه الصفحة.', 'Your orders are kept in your account. Sign in to see where each one is, and you come back to this page.')}</p>
        <Link className="solid" to="/login" replace state={way}>{t('تسجيل الدخول', 'Sign in')}</Link>
        <Link className="link" to="/register" replace state={way}>{t('ليس عندي حساب، أريد إنشاء واحد', 'I have no account yet, create one')}</Link>
      </div>
      <Help />
    </div>
  );
}
export const Gate = () => <Private guest={<Guest />} />;
