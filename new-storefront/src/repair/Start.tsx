import type { ReactNode, RefObject } from 'react';
import { Link } from 'react-router';
import { shortDay } from '../lib/date';
import { useLang } from '../lib/lang';
import type { Repair } from './api';
import { Broken } from './Broken';
import { Remove } from './parts';
import { said } from './words';

// The broken place of the example is a mark drawn on the approved photo of a whole box. It says so on the page.
const MARK = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 900" preserveAspectRatio="none"><path d="M292 524 318 486 350 470 374 446 412 466 452 442 502 434 530 418 572 430 584 462 556 484 534 512 528 541 440 538 398 543 350 538 318 543Z"/></svg>')}`;

/** What the page is for: the same box twice, and its broken place takes its colour in the second. */
export function Start({ head, action, children }: { head: RefObject<HTMLHeadingElement | null>; action: ReactNode; children?: ReactNode }) {
  const { t } = useLang();
  return (
    <section className="rp-start">
      <div className="rp-start-words">
        <h1 ref={head} tabIndex={-1}>{t('رمّم صندوقك', 'Repair your box')}</h1>
        <p className="rp-lead">{t('صوّر صندوق الموزاييك المكسور ولوّن مكان الكسر، فترى كيف قد يبدو بعد الترميم. ثم يخبرك المتجر بالسعر.', 'Photograph your broken mosaic box and paint the broken place. You see how it may look when repaired, and then the store tells you the price.')}</p>
        {action}
        <p>{t('لصناديق الموزاييك الخشبية فقط. لا تدفع شيئاً الآن.', 'Only for wooden mosaic boxes. You pay nothing now.')}</p>
        {children}
      </div>
      <div className="rp-pair" data-example>
        <figure><Broken src="/repair/box.webp" place={MARK} ratio={0.8} alt={t('صندوق موزاييك مثمّن ينقص غطاءه جزء من الزخرفة', 'An eight-sided mosaic box; a part of the pattern on its lid is missing')} eager /><figcaption>{t('قبل', 'Before')}</figcaption></figure>
        <figure><Broken src="/repair/box.webp" place={MARK} fills={[0.4, 0.82]} ratio={0.8} alt={t('الصندوق نفسه كاملاً', 'The same box, whole')} eager /><figcaption>{t('بعد', 'After')}</figcaption></figure>
        <p>{t('مثال: رسمنا المكان الناقص على صورة صندوق سليم.', 'An example: we drew the missing place on the photo of a whole box.')}</p>
      </div>
    </section>
  );
}

/** How it goes, before the first press. */
export function How() {
  const { t } = useLang();
  return (
    <section className="rp-how" aria-labelledby="rp-how">
      <h2 id="rp-how">{t('3 خطوات', '3 steps')}</h2>
      <ol>{([
        [t('صوّر الغطاء من فوق', 'Photograph the lid from above'), t('بهاتفك، والصندوق في الضوء.', 'With your phone, and the box in good light.')],
        [t('لوّن مكان الكسر بإصبعك', 'Paint the broken place with a finger'), t('نحضّر لك صورة الصندوق كاملاً. قد يستغرق ذلك حتى 5 دقائق.', 'We prepare a picture of the whole box. It can take up to 5 minutes.')],
        [t('أرسل الصورة إلى المتجر', 'Send the picture to the store'), t('يرد عليك بالسعر، ولا يبدأ العمل قبل موافقتك.', 'It answers with the price, and no work starts before you agree.')],
      ]).map(([name, line], i) => <li key={name}><b aria-hidden="true">{i + 1}</b><div><strong>{name}</strong><p>{line}</p></div></li>)}</ol>
    </section>
  );
}

/** The photos of before, with where each one stands. */
export function Past({ of }: { of: Repair[] }) {
  const { t, lang } = useLang();
  if (!of.length) return null;
  return (
    <section className="rp-past" aria-labelledby="rp-past">
      <h2 id="rp-past">{t('صورك السابقة', 'Your earlier photos')}</h2>
      <p>{t('لا يراها أحد غيرك. المتجر يرى ما ترسله إليه فقط.', 'Nobody else sees them. The store sees only what you send to it.')}</p>
      <ul>{of.map((one) => (
        <li key={one.id}>
          <Link to={`/repair/${one.id}`}><Broken src={one.photo_url} place={one.result_url ? null : one.place_url} ratio={0.8} alt="" /><strong>{said(one, lang)}</strong><span><time dateTime={one.created_at}>{shortDay(one.created_at, lang)}</time></span></Link>
          <Remove of={one}>{t('احذف', 'Delete')}<span className="sr"> {said(one, lang)}{t('، ', ', ')}{shortDay(one.created_at, lang)}</span></Remove>
        </li>
      ))}</ul>
    </section>
  );
}
