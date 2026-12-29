import { useLang } from '../lib/lang';
import { shop } from '../lib/api';
import { useLoad } from '../lib/load';
import { useTitle } from '../lib/title';
import { Link, useLocation } from 'react-router';
import { Help } from '../parts/Help';
import { Private } from '../parts/Private';
import { Relief } from '../parts/Relief';
import { SCENE } from '../room/words';
import '../styles/in-room.css';
import { Question } from './Question';

/** A guest reads what the page makes and why it needs an account. */
function Guest() {
  const { t, lang } = useLang(), words = SCENE[lang];
  // With the product that the customer came with, if there is one (`?product=42`).
  const from = `/scene-editor${useLocation().search}`;
  const { data } = useLoad('products', shop.all), piece = data?.find((one) => one.images.length > 0);
  useTitle(words.documentTitle);
  return (
    <div className="easy">
      <div className="rm rm-guest">
        <Question name={null} place="" />
        <div className="rm-guest-words">
          <p className="rm-lead">{t('اختر منتجاً من المتجر، وارفع صورة المكان الذي تريد أن تراه فيه. نصنع لك صورة له في مكانك، قبل أن تشتري.', 'Choose a product of the shop and add a photo of the place where you want to see it. We make you a picture of it there, before you buy.')}</p>
          <p>{words.needsAccount}</p>
          <p className="rm-ways"><Link className="solid" to="/login" replace state={{ from }}>{t('تسجيل الدخول', 'Sign in')}</Link><Link className="outline" to="/register" replace state={{ from }}>{t('إنشاء حساب', 'Create account')}</Link></p>
        </div>
        <Relief className="rm-guest-piece" src={piece?.images[0]} shown={0.5} eager />
      </div>
      <Help />
    </div>
  );
}
export const Gate = () => <Private guest={<Guest />} />;
