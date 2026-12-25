import { MessageCircle, MessagesSquare, PenLine, Phone } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useNoQuestions } from '../account/storeRating';
import { openAssistant } from '../assistant/open';
import { ListenToAll } from '../contact/Listen';
import { useContact, useSupport, type ConversationFacts, type Support } from '../contact/useContact';
import { waysToReach } from '../contact/ways';
import { CONTACT_COPY } from '../contact/words/contact';
import { useLang } from '../lib/lang';
import type { User } from '../lib/session';
import { Help, whatsappFor } from '../parts/Help';
import '../styles/relief.css';
import '../styles/talk.css';
import { OneConversation } from './OneConversation';
import { Writing } from './Writing';

/** «+963 937 257 257» in two halves, which stand under each other on a narrow page and never break elsewhere. */
function Digits({ text }: { text: string }) {
  const all = text.split(' '), half = Math.ceil(all.length / 2);
  return <bdi className="tk-digits" dir="ltr"><span>{all.slice(0, half).join(' ')}</span> <span>{all.slice(half).join(' ')}</span></bdi>;
}

/** Two people reach for each other: WhatsApp comes in from one side of the wall, the phone from the other. Each number is one large control. */
function Lines({ product }: { product: number | null }) {
  const { t, lang } = useLang(), { whatsapp, phone } = waysToReach(lang);
  const about = product ? t(`مرحباً، أريد أن أسأل عن هذا المنتج: ${location.origin}/products/${product}`, `Hello, I want to ask about this product: ${location.origin}/products/${product}`) : undefined;
  return (
    <div className="tk-lines">
      <a className="tk-way" href={whatsappFor(about)} target="_blank" rel="noreferrer"><span className="tk-do"><MessageCircle aria-hidden /> {t('راسلنا على واتساب', 'Message us on WhatsApp')}</span> <Digits text={whatsapp.text} /></a>
      <a className="tk-way" data-other href={phone.href}><span className="tk-do"><Phone aria-hidden /> {t('اتصل بنا', 'Call us')}</span> <Digits text={phone.text} /></a>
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

function Hall({ letter, product, children }: { letter?: ReactNode; product: number | null; children?: ReactNode }) {
  const { t, lang } = useLang();
  return (
    <>
      <header className="tk-head">
        <div><h1>{CONTACT_COPY[lang].title}</h1><p>{t('تحدّث مع أحد موظفي المتجر بالطريقة الأسهل لك.', 'Talk to somebody at the store, in the way that is easiest for you.')}</p></div>
        {letter}
      </header>
      <Lines product={product} />
      {children}
    </>
  );
}

/** The store has answered: its letter lies beside the title until it is opened. */
function Arrived({ of, open, count }: { of: ConversationFacts; open: () => void; count: string }) {
  const { t, lang } = useLang();
  return (
    <div className="tk-arrived"><div>
      <p><strong>{CONTACT_COPY[lang].supportTeam}</strong> <span>{count}</span></p>
      <p className="tk-cut" dir="auto">{of.last?.text}</p>
      <button type="button" className="outline" onClick={open}>{t('اقرأ الردّ', 'Read the answer')}<span className="sr">: {of.name}</span></button>
    </div></div>
  );
}

/** Every conversation is one line of a ledger: when, what about, and who has written last. */
function Ledger({ support }: { support: Support }) {
  const { t } = useLang();
  return (
    <ul className="tk-ledger">
      {support.conversations?.map(({ id, name, about, last, lastActive, closed, status, unread, unreadText }) => (
        <li key={id} data-unread={unread > 0 || undefined}>
          <button type="button" ref={support.place(`open:${id}`)} onClick={() => support.openConversation(id)}>
            <strong><bdi>{name}</bdi></strong>
            {last && <span className="tk-cut">{last.who}{t(': ', ': ')}<bdi>{last.text}</bdi></span>}
            <span className="tk-facts">{[about && about !== name && <bdi>{about}</bdi>, lastActive && <time dateTime={lastActive.iso}>{lastActive.text}</time>].filter(Boolean).map((one, i) => <Fragment key={i}>{i > 0 && t('، ', ', ')}{one}</Fragment>)}</span>
            <span className="tk-turn">{unread > 0 ? unreadText : closed ? status : last?.by === 'support_team' ? t('وصلك ردّ', 'Answered') : t('بانتظار الردّ', 'Waiting for the answer')}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Mine({ user }: { user: User }) {
  const { t, lang } = useLang(), words = CONTACT_COPY[lang];
  const support = useSupport(user), { showing, conversations, close, problem, why, writing } = support;
  const alone = showing === 'new' && !close; // the first message of a customer stands under the numbers
  const fresh = conversations?.filter(({ unread }) => unread > 0) ?? [], [first] = fresh;
  const leave = close && <button type="button" className="link tk-back" onClick={close}>{words.back}</button>;
  return (
    <>
      <ListenToAll {...support.listening} />
      {support.open ? <OneConversation key={support.open.conversation.id} open={support.open} heading={support.place('conversation')} leave={leave} startNew={support.startNew} />
        : showing === 'new' && !alone ? <Writing key={writing.origin} writing={writing} heading={support.place('new')} leave={leave} /> : (
          <Hall product={writing.product} letter={first && <Arrived of={first} open={() => support.openConversation(first.id)} count={first.unreadText} />}>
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
                  <Ledger support={support} />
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
