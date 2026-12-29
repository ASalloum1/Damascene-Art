import { MessageCircle, MessagesSquare, PenLine, Phone } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useNoQuestions } from '../account/storeRating';
import { openAssistant } from '../assistant/open';
import { ListenToAll } from '../contact/Listen';
import { useContact, useSupport } from '../contact/useContact';
import { waysToReach } from '../contact/ways';
import { CONTACT_COPY } from '../contact/words/contact';
import { useLang } from '../lib/lang';
import { useMedia } from '../lib/media';
import type { User } from '../lib/session';
import { Help, whatsappFor } from '../parts/Help';
import '../styles/relief.css';
import '../styles/talk.css';
import { Conversations } from './Conversations';
import { OneConversation } from './OneConversation';
import { Writing } from './Writing';

/** Two people reach for each other: WhatsApp comes in from one side of the wall, the phone from the other. Each number is one control. */
function Lines({ product }: { product: number | null }) {
  const { t, lang } = useLang(), { whatsapp, phone } = waysToReach(lang);
  const about = product ? t(`مرحباً، أريد أن أسأل عن هذا المنتج: ${location.origin}/products/${product}`, `Hello, I want to ask about this product: ${location.origin}/products/${product}`) : undefined;
  return (
    <div className="tk-lines">
      <a className="tk-way" href={whatsappFor(about)} target="_blank" rel="noreferrer"><span className="tk-do"><MessageCircle aria-hidden /> {t('راسلنا على واتساب', 'Message us on WhatsApp')}</span> <bdi className="tk-digits" dir="ltr">{whatsapp.text}</bdi></a>
      <a className="tk-way" data-other href={phone.href}><span className="tk-do"><Phone aria-hidden /> {t('اتصل بنا', 'Call us')}</span> <bdi className="tk-digits" dir="ltr">{phone.text}</bdi></a>
    </div>
  );
}

/** The quieter ways: an email, a visit, and the assistant. */
function OtherWays({ guest }: { guest?: boolean }) {
  const { t, lang } = useLang(), words = CONTACT_COPY[lang], { email, instagram, addresses, hours } = waysToReach(lang);
  return (
    <section className="tk-other" aria-labelledby="tk-other">
      <h2 id="tk-other">{words.otherWays}</h2>
      <ul>
        <li>{email.name}<a className="link" href={email.href}><bdi dir="ltr">{email.text}</bdi></a></li>
        <li>{instagram.name}<a className="link" href={instagram.href} target="_blank" rel="noreferrer"><bdi dir="ltr">{instagram.text}</bdi></a></li>
        <li>{t('زرنا في أحد فروعنا', 'Visit one of our branches')}<Link className="link" to={addresses.to}>{addresses.name}{t(' و', ' and ')}{lang === 'ar' ? hours.name : hours.name.toLowerCase()}</Link></li>
        <li>{guest ? words.assistantBody : t('المساعد في الموقع يجيب عن الأسئلة البسيطة.', 'The assistant on this site answers simple questions.')}<button type="button" className="outline" onClick={() => openAssistant()}><MessagesSquare aria-hidden /> {words.askAssistant}</button></li>
      </ul>
    </section>
  );
}

function Hall({ product, children }: { product: number | null; children?: ReactNode }) {
  const { t, lang } = useLang();
  return (
    <>
      <header className="tk-head">
        <h1>{CONTACT_COPY[lang].title}</h1>
        <p>{t('تحدّث مع أحد موظفي المتجر بالطريقة الأسهل لك.', 'Talk to somebody at the store, in the way that is easiest for you.')}</p>
      </header>
      <Lines product={product} />
      {children}
    </>
  );
}

function Mine({ user }: { user: User }) {
  const { t, lang } = useLang(), words = CONTACT_COPY[lang];
  const support = useSupport(user), { showing, conversations, close, problem, why, writing, open } = support;
  // With room for both, the conversations stay beside what is open, and nothing moves when another one is opened. On a phone they take turns.
  const beside = useMedia('(min-width: 901px)'), inside = Boolean(open) || showing === 'new';
  const coming = <div className="tk-coming" role="status"><span className="sr">{words.loadingList}</span><i /><i /><i /></div>;
  // The first message of a customer stands under the numbers, and any other one beside the conversations or on a page of its own. The form
  // waits until it is known which: in another place it would be a new one, and a photo that is being chosen would be lost.
  if (showing === 'new' && !close) return (
    <><ListenToAll {...support.listening} /><Hall product={writing.product}>{conversations ? <Writing key={writing.key} writing={writing} heading={support.place('new')} first /> : coming}</Hall><OtherWays /></>
  );
  const leave = close && !beside && <button type="button" className="link tk-back" onClick={close}>{words.back}</button>;
  const desk = (
    <div className="tk-desk">
      {(beside || !inside) && (
        <section className="tk-list" aria-labelledby="tk-list">
          <header>
            <h2 id="tk-list" ref={support.place('conversations')} tabIndex={-1}>{words.conversations}</h2>
            <button type="button" className="outline" onClick={support.startNew}><PenLine aria-hidden /> {words.newMessage}</button>
          </header>
          {showing === 'unknown' && <div className="tk-say" role="alert"><p><strong>{words.unknown}</strong></p>{close && <button type="button" className="outline" onClick={close}>{words.allConversations}</button>}</div>}
          {problem && <div className="tk-say" role="alert"><p><strong>{problem}</strong></p><p>{why}</p><button type="button" className="outline" onClick={support.retry}>{words.retry}</button></div>}
          {showing === 'loading' && coming}
          {conversations && conversations.length > 0 && <Conversations support={support} all={conversations} />}
        </section>
      )}
      {open ? <OneConversation key={open.conversation.id} open={open} heading={support.place('conversation')} alone={!beside} leave={leave} startNew={support.startNew} />
        : showing === 'loading' ? beside && <div className="tk-card" aria-hidden />
          : (beside || showing === 'new') && <Writing key={writing.key} writing={writing} heading={support.place('new')} alone={!beside} leave={leave} />}
    </div>
  );
  return (
    <>
      <ListenToAll {...support.listening} />
      {beside || !inside ? <Hall product={writing.product}>{desk}</Hall> : desk}
      {beside || !inside ? <OtherWays /> : <Help>{t('إن كان الأمر عاجلاً فاتصل بنا.', 'If it is urgent, call us.')}</Help>}
    </>
  );
}

/** Somebody to talk to at once; then writing here, for whoever has an account. */
export function Contact() {
  const { t, lang } = useLang(), words = CONTACT_COPY[lang];
  const { state, user, from } = useContact();
  useNoQuestions();
  const asked = Number(new URLSearchParams(from.from.split('?')[1]).get('product')) || null;
  return (
    <div className="easy tk">
      {user ? <Mine key={user.id} user={user} /> : (
        <>
          <Hall product={asked}>
            <section className="tk-here" aria-labelledby="tk-here">
              <header><h2 id="tk-here">{t('أو اكتب لنا هنا', 'Or write to us here')}</h2><p>{t('اكتب لنا ما حدث، وأرفق صورة إن أردت.', 'Tell us what happened, and add a photo if you like.')}</p></header>
              {state === 'asking' ? <div className="tk-coming"><i /></div> : (
                <div className="tk-say">
                  <p><strong>{words.visitorTitle}</strong></p><p>{words.visitorBody}</p>
                  <p className="tk-both"><Link className="outline" to="/login" state={from}>{words.signIn}</Link><Link className="link" to="/register" state={from}>{words.register}</Link></p>
                </div>
              )}
            </section>
          </Hall>
          <OtherWays guest />
        </>
      )}
    </div>
  );
}
