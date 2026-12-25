import { useLang } from '../lib/lang';
import { shop } from '../lib/api';
import { useLoad } from '../lib/load';
import { useTitle } from '../lib/title';
import { Link } from 'react-router';
import { Help } from '../parts/Help';
import { Private } from '../parts/Private';
import { Relief } from '../parts/Relief';
import { SCENE } from '../room/words';
import '../styles/in-room.css';
import { Question } from './Question';

/** A guest reads what the page makes and why it needs an account. */
function Guest() {
  const { t, lang } = useLang(), words = SCENE[lang];
  const { data } = useLoad('products', shop.all), piece = data?.find((one) => one.images.length > 0);
  useTitle(words.documentTitle);
  return (
    <div className="easy">
      <div className="rm rm-guest">
        <Question name={null} place="" />
        <div className="rm-guest-words">
          <p className="rm-lead">{t('اختر منتجاً من المتجر، واكتب أين تريد أن تراه في بيتك. نصنع لك صورة له في ذلك المكان، قبل أن تشتري.', 'Choose a product of the shop and write where in your home you want to see it. We make you a picture of it in that place, before you buy.')}</p>
          <p>{words.needsAccount}</p>
          <p className="rm-ways"><Link className="solid" to="/login" state={{ from: '/scene-editor' }}>{t('تسجيل الدخول', 'Sign in')}</Link><Link className="outline" to="/register" state={{ from: '/scene-editor' }}>{t('إنشاء حساب', 'Create account')}</Link></p>
        </div>
        <Relief className="rm-guest-piece" src={piece?.images[0]} shown={0.5} eager />
      </div>
      <Help />
    </div>
  );
}
export const Gate = () => <Private guest={<Guest />} />;
