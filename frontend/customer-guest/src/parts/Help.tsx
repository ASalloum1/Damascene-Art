import { MessageCircle, MessagesSquare, Phone } from 'lucide-react';
import { openAssistant } from '../assistant/open';
import { STORE_CONTACT } from '../lib/contact';
import { useLang } from '../lib/lang';
import '../styles/easy.css';

/** The store on WhatsApp. `about` is the message that the customer finds written there, and can change. */
export const whatsappFor = (about?: string) => `${STORE_CONTACT.whatsapp.href}${about ? `?text=${encodeURIComponent(about)}` : ''}`;

/** Somebody to ask, in words, where a person can get stuck. The assistant stands here too, so that its round button does not lie over the page. */
export function Help({ about, children }: { about?: string; children?: string }) {
  const { t } = useLang();
  return (
    <aside className="help" aria-labelledby="help">
      <h2 id="help">{t('تحتاج مساعدة؟', 'Need help?')}</h2>
      <p>{children ?? t('اسألنا قبل الطلب أو بعده.', 'Ask us before you order or after.')}</p>
      <ul>
        <li><a className="outline" href={whatsappFor(about)} target="_blank" rel="noreferrer"><MessageCircle aria-hidden /> {t('راسلنا على واتساب', 'Message us on WhatsApp')}</a></li>
        <li><a className="outline" href={STORE_CONTACT.phone.href}><Phone aria-hidden /> {t('اتصل بنا', 'Call us')} <bdi dir="ltr">{STORE_CONTACT.phone.text}</bdi></a></li>
        <li><button type="button" className="outline" onClick={() => openAssistant()}><MessagesSquare aria-hidden /> {t('اسأل المساعد في الموقع', 'Ask the assistant on this site')}</button></li>
      </ul>
    </aside>
  );
}
