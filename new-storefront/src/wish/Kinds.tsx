import type { ReactNode, RefObject } from 'react';
import { Link } from 'react-router';
import { shop } from '../lib/api';
import { useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { surfaceStyle, useSurface } from '../lib/surface';
import { Relief } from '../parts/Relief';
import type { RequestKind } from '../requests/lines';
import type { CustomOrdering } from '../requests/useCustomOrder';
import { REQUEST_COPY } from '../requests/words/request';

type Props = {
  title: RefObject<HTMLHeadingElement | null>;
  /** For a customer: what a press on a kind does, and whether something was written for it before. */
  choose?: Pick<CustomOrdering, 'kindButton' | 'begun'>;
  /** For a guest: where sign-in leads back to. */
  back?: (kind: RequestKind) => string;
};

/** One, or many: what is not made yet is only carved. What is asked, in how many steps, and that nothing is paid is said before the first one. */
export function Kinds({ title, choose, back }: Props) {
  const { t, lang } = useLang();
  const words = REQUEST_COPY[lang], { data } = useLoad('pieces', shop.all);
  const shown = data?.filter((one) => one.images[0]) ?? [], one = shown[0]?.images[0], many = shown.find((piece) => piece.category?.id !== shown[0]?.category?.id)?.images[0] ?? one;
  const first = useSurface(one), second = useSurface(many);
  const wall = (kind: RequestKind, inside: ReactNode) => {
    const look = { className: 'wr-kind ground', style: surfaceStyle(kind === 'custom' ? first : second) };
    return choose ? <button {...choose.kindButton(kind)} {...look}>{inside}</button> : <Link to="/login" state={{ from: back!(kind) }} {...look}>{inside}</Link>;
  };
  const go = (kind: RequestKind) => (back ? t('سجّل الدخول وابدأ الطلب', 'Sign in and start') : choose!.begun(kind) ? t('أكمل ما بدأته', 'Go on with your request') : kind === 'custom' ? t('ابدأ طلباً مخصصاً', 'Start a custom order') : t('ابدأ طلب جملة', 'Start a wholesale request'));
  return (
    <>
      <header className="wr-first">
        <h1 ref={title} tabIndex={-1}>{words.kindQuestion}</h1>
        <p>{t('تصف لنا ما تريد وتكتب ميزانيتك التقريبية، ثم نتواصل معك للاتفاق على السعر.', 'You describe what you want and give an approximate budget. Then we contact you to agree on the price.')} <strong>{t('4 خطوات قصيرة، ولا تدفع شيئاً الآن.', '4 short steps, and you pay nothing now.')}</strong>{back && <> {t('يُرسل الطلب من حسابك، لذلك تسجّل الدخول أولاً ثم تعود إلى هنا.', 'The request is sent from your account, so you sign in first and then come back here.')}</>}</p>
      </header>
      <div className="wr-kinds">
        {wall('custom', <>
          <span className="wr-kind-one">{one && <Relief src={one} eager />}</span>
          <span className="wr-kind-words"><strong>{t('واحد كما تصفه', 'One, as you describe it')}</strong><span>{words.customChoiceMeaning}</span><span className="solid">{go('custom')}</span></span>
        </>)}
        {wall('wholesale', <>
          <span className="wr-kind-many">{many && Array.from({ length: 9 }, (_, i) => <Relief key={i} src={many} eager />)}</span>
          <span className="wr-kind-words"><strong>{t('كمية لمؤسستك', 'Many, for your organization')}</strong><span>{words.wholesaleChoiceMeaning} {words.wholesaleAudience} {t('5 خطوات.', '5 steps.')}</span><span className="outline">{go('wholesale')}</span></span>
        </>)}
      </div>
      <p className="wr-repair">{t('عندك صندوق موزاييك مكسور؟', 'Do you have a broken mosaic box?')} <Link className="link" to="/repair">{t('رمّم صندوقك', 'Repair your box')}</Link></p>
    </>
  );
}
