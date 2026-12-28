import { MessageCircle, Phone, Send, Square, X } from 'lucide-react';
import { useId } from 'react';
import { STORE_CONTACT } from '../lib/contact';
import { useMedia } from '../lib/media';
import { useSession } from '../lib/session';
import { whatsappFor } from '../parts/Help';
import { PictureCard } from '../picture/PictureCard';
import { Letter, SignIn } from './Letter';
import { Orders } from './Orders';
import { Products } from './Products';
import { Answer, Question } from './Said';
import { useConversation, type Said } from './useConversation';
import type { Words } from './words';

/** The assistant is a piece of the wall that slides in from the left. The customer stands on its right side and the assistant on its left, in both languages. */
export function Window() {
  const covers = useMedia('(max-width: 83.75em)'), id = useId();
  const { box, thread, field, follow, words, question, said, busy, fresh, waiting, slow, offline, down, lang, dir, ask, close, startOver } = useConversation({ covers });
  const send = () => { if (!question.go()) field.current?.focus(); };
  // Another page closes the window by itself. The page that is open already would stay hidden behind it.
  const leave = () => { if (covers) close(); };
  return (
    <>
      {covers && <div className="as-behind" onClick={close} aria-hidden="true" />}
      <section ref={box} id="assistant" className="as easy" role="dialog" aria-modal={covers || undefined} aria-label={words.label} lang={lang} dir={dir}>
        <i className="as-wall" aria-hidden="true" />
        <header className="as-head"><h2>{words.title}</h2><button type="button" className="quiet" onClick={close}><X aria-hidden /> {words.close}</button></header>
        <div ref={thread} className="as-thread" {...follow} onClick={(event) => { if (event.defaultPrevented) leave(); /* a link of the site took the press */ }}>
          {fresh ? (
            <div className="as-fresh">
              <div className="as-hello">
                <div><p>{words.purpose}</p><h3>{words.greeting}</h3></div>
                <img src="/mirror/mirror-whole.webp" width={640} height={885} alt="" />
              </div>
              <ul>{words.suggestions.map((one) => <li key={one}><button type="button" onClick={() => ask(one)}>{one}</button></li>)}</ul>
              <Person words={words} />
            </div>
          ) : (
            <>
              {said.map((one) => <One key={one.id} one={one} words={words} busy={busy} offline={offline} leave={leave} />)}
              {waiting && <p className="as-wait" role="status"><span>{slow ? words.slow : words.typing}</span></p>}
              {down && <Person words={words} />}
              {!busy && <p className="as-clear"><button type="button" className="link" onClick={startOver}>{words.clear}</button></p>}
            </>
          )}
        </div>
        <div className="as-ask">
          <label htmlFor={id}>{words.question}</label>
          <textarea ref={field} id={id} rows={1} enterKeyHint="send" dir={question.text ? 'auto' : undefined} value={question.text} onChange={question.type} onKeyDown={question.keys} aria-invalid={question.over || undefined} aria-describedby={`${id}-says`} />
          {busy
            ? <button key="do" type="button" className="outline" onClick={send}><Square aria-hidden /> {words.stop}</button>
            : <button key="do" type="button" className="solid" onClick={send} aria-disabled={!question.ready || undefined}><Send aria-hidden /> {words.send}</button>}
          <p id={`${id}-says`} role="status">{question.problem ? <span className="as-bad">{question.problem}</span> : offline ? words.state.offline : null}{question.length > question.most - 100 && <bdi dir="ltr"> {question.length} / {question.most}</bdi>}</p>
        </div>
      </section>
    </>
  );
}

function One({ one, words, busy, offline, leave }: { one: Said; words: Words; busy: boolean; offline: boolean; leave: () => void }) {
  const isGuest = useSession().state === 'guest';
  if (one.by === 'shop') return <div className="as-shop"><Answer>{one.text}</Answer></div>;
  if (one.by === 'assistant') return (
    <>
      <div className="as-answer" aria-busy={one.writing || undefined}><span className="sr">{words.its}</span><Answer>{one.text}</Answer></div>
      {one.picture ? <PictureCard id={one.id} picture={one.picture} change={one.draw} among={one.products?.map(({ id }) => id)} signIn={<SignIn words={words} className="pc-do" />} /> : one.products && <Products shown={one.products} />}
      {one.picture?.made && <div className="as-answer"><Answer>{words.changeIt}</Answer></div>}
      {one.person ? <Letter letter={one.person} words={words} leave={leave} /> : one.orders?.length ? <Orders ids={one.orders} className="as-products" /> : null}
      {one.signIn && !one.person && !one.picture && isGuest && <SignIn words={words} className="as-sign-in" />}
      {one.askNow && <><p className="as-signed-in">{words.signedIn}</p><button type="button" className="solid as-sign-in" onClick={one.askNow} disabled={offline}>{words.askNow}</button></>}
      {one.also && <div className="as-answer"><Answer>{one.also}</Answer></div>}
    </>
  );
  return (
    <div className="as-question">
      <div className="as-mine"><span className="sr">{words.mine}</span><Question>{one.text}</Question></div>
      {one.again && !busy && <button type="button" className="outline" onClick={one.again} aria-label={words.resendLabel(one.text)}>{words.notSent}</button>}
    </div>
  );
}

/** A program is not everybody's choice. */
function Person({ words }: { words: Words }) {
  return (
    <div className="as-person">
      <p>{words.person}</p>
      <a className="link" href={whatsappFor()} target="_blank" rel="noreferrer"><MessageCircle aria-hidden /> {words.whatsapp}</a>
      <a className="link" href={STORE_CONTACT.phone.href}><Phone aria-hidden /> <span>{words.call} <bdi dir="ltr">{STORE_CONTACT.phone.text}</bdi></span></a>
    </div>
  );
}
