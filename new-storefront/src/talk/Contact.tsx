import { Clock, MailCheck, MailOpen, MessageCircle, MessagesSquare, PenLine, Phone } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useNoQuestions } from '../account/storeRating';
import { openAssistant } from '../assistant/open';
import { ListenToAll } from '../contact/Listen';
import { useContact, useSupport, type Support } from '../contact/useContact';
import { waysToReach } from '../contact/ways';
import { CONTACT_COPY } from '../contact/words/contact';
import { useLang } from '../lib/lang';
import type { User } from '../lib/session';
import { Help, whatsappFor } from '../parts/Help';
import '../styles/relief.css';
import '../styles/talk.css';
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
  const { t, lang } = useLang(), words = CONTACT_COPY[lang], { email, addresses, hours } = waysToReach(lang);
  return (
    <section className="tk-other" aria-labelledby="tk-other">
      <h2 id="tk-other">{words.otherWays}</h2>
      <ul>
        <li>{email.name}<a className="link" href={email.href}><bdi dir="ltr">{email.text}</bdi></a></li>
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

/**
 * Every conversation is an envelope with its subject written on it, and its state is seen before it is read: an answer that
 * was not read yet stands out of the open envelope, what waits is sealed, and what is over is marked as closed.
 */
function Mail({ support }: { support: Support }) {
  const { t } = useLang();
  return (
    <ul className="tk-mail">
      {support.conversations?.map(({ id, name, about, last, lastActive, closed, status, unread, unreadText }) => {
        const fresh = unread > 0, answered = last?.by === 'support_team', State = fresh ? MailOpen : closed ? null : answered ? MailCheck : Clock;
        const said = last && <>{last.who}{t(': ', ': ')}<bdi>{last.text}</bdi></>;
        return (
          <li key={id} data-state={fresh ? 'fresh' : closed ? 'closed' : answered ? 'answered' : 'waiting'}>
            <button type="button" ref={support.place(`open:${id}`)} onClick={() => support.openConversation(id)}>
              {fresh && <><i className="tk-flap" aria-hidden /><span className="tk-out"><span className="tk-cut">{said}</span></span></>}
              <span className="tk-cover">
                <i className="tk-stamp" aria-hidden style={{ backgroundPositionX: `${(id % 5) * 25}%` }} />
                <strong data-long={name.length > 32 || undefined}><bdi>{name}</bdi></strong>
                {!fresh && said && <span className="tk-cut">{said}</span>}
                <span className="tk-foot">
                  <span className="tk-facts">{[about && about !== name && <bdi>{about}</bdi>, lastActive && <time dateTime={lastActive.iso}>{lastActive.text}</time>].filter(Boolean).map((one, i) => <Fragment key={i}>{i > 0 && t('، ', ', ')}{one}</Fragment>)}</span>
                  <span className="tk-turn">{State && <State aria-hidden />} {fresh ? unreadText : closed ? status : answered ? t('وصلك ردّ', 'Answered') : t('بانتظار الردّ', 'Waiting for the answer')}</span>
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Mine({ user }: { user: User }) {
  const { t, lang } = useLang(), words = CONTACT_COPY[lang];
  const support = useSupport(user), { showing, conversations, close, problem, why, writing } = support;
  const alone = showing === 'new' && !close; // the first message of a customer stands under the numbers
  const leave = close && <button type="button" className="link tk-back" onClick={close}>{words.back}</button>;
  return (
    <>
      <ListenToAll {...support.listening} />
      {support.open ? <OneConversation key={support.open.conversation.id} open={support.open} heading={support.place('conversation')} leave={leave} startNew={support.startNew} />
        : showing === 'new' && !alone ? <Writing key={writing.origin} writing={writing} heading={support.place('new')} leave={leave} /> : (
          <Hall product={writing.product}>
            {alone ? <Writing key={writing.origin} writing={writing} heading={support.place('new')} first /> : (
              <section className="tk-here" aria-labelledby="tk-here">
                <header>
                  <h2 id="tk-here" ref={support.place('conversations')} tabIndex={-1}>{conversations?.length ? words.conversations : t('أو اكتب لنا هنا', 'Or write to us here')}</h2>
                  <p>{t('اكتب لنا ما حدث، وأرفق صورة إن أردت.', 'Tell us what happened, and add a photo if you like.')} {words.teamNote}</p>
                  <button type="button" className="outline" onClick={support.startNew}><PenLine aria-hidden /> {words.newMessage}</button>
                </header>
                <div>
                  {showing === 'unknown' && <div className="tk-say" role="alert"><p><strong>{words.unknown}</strong></p>{close && <button type="button" className="outline" onClick={close}>{words.allConversations}</button>}</div>}
                  {problem && <div className="tk-say" role="alert"><p><strong>{problem}</strong></p><p>{why}</p><button type="button" className="outline" onClick={support.retry}>{words.retry}</button></div>}
                  {showing === 'loading' && <div className="tk-coming" role="status"><span className="sr">{words.loadingList}</span><i /><i /><i /></div>}
                  <Mail support={support} />
                </div>
              </section>
            )}
          </Hall>
        )}
      {showing === 'conversation' || (showing === 'new' && !alone) ? <Help>{t('إن كان الأمر عاجلاً فاتصل بنا.', 'If it is urgent, call us.')}</Help> : <OtherWays />}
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
