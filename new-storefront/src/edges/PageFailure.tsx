import { MessageCircle, Phone } from 'lucide-react';
import { STORE_CONTACT } from '../lib/contact';
import { useLang } from '../lib/lang';
import { Help, whatsappFor } from '../parts/Help';
import { RowStill } from '../header/Row';
import { Opening } from './PageOpening';
import { Place } from './Place';
import { usePageFailure } from './usePageFailure';

/** For the `errorElement` of a route: a page that did not arrive, or that broke. `bare`: the site around it is gone too, so nothing here may need it. */
export function PageFailure({ bare }: { bare?: boolean }) {
  const { t } = useLang(), { state, title, line, words, head, retry } = usePageFailure();
  if (state === 'again') return <>{bare && <RowStill />}<div className="eg-open"><h1 ref={head} tabIndex={-1}><Opening>{title}</Opening></h1></div></>;
  const about = t(`مرحباً، لا تُفتح معي هذه الصفحة: ${location.origin}${location.pathname}`, `Hello, this page does not open for me: ${location.origin}${location.pathname}`);
  return (
    <div className="easy" data-page={state}>
      {bare && <RowStill />}
      <Place title={title} head={head}>
        <p>{line}</p>
        <button type="button" className="solid" onClick={retry}>{words.retry}</button>
      </Place>
      {bare ? (
        <p className="eg-ways eg-calls">
          <a className="outline" href={whatsappFor(about)} target="_blank" rel="noreferrer"><MessageCircle aria-hidden /> {t('راسلنا على واتساب', 'Message us on WhatsApp')}</a>
          <a className="outline" href={STORE_CONTACT.phone.href}><Phone aria-hidden /> {t('اتصل بنا', 'Call us')} <bdi dir="ltr">{STORE_CONTACT.phone.text}</bdi></a>
        </p>
      ) : <Help about={about}>{state === 'broken' ? t('أخبرنا بما حدث، ونساعدك في ما أردت أن تفعله.', 'Tell us what happened, and we help you with what you wanted to do.') : t('إن لم تُفتح الصفحة، فراسلنا أو اتصل بنا.', 'If the page does not open, message us or call us.')}</Help>}
    </div>
  );
}
