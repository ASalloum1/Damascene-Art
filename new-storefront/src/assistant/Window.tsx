import { MessageCircle, Phone, Send, Square, X } from 'lucide-react';
import { useId } from 'react';
import { STORE_CONTACT } from '../lib/contact';
import { useMedia } from '../lib/media';
import { whatsappFor } from '../parts/Help';
import { Answer, Question } from './Said';
import { useConversation, type Said } from './useConversation';

/** The assistant is a piece of the wall that slides in. What the customer asks is carved in it, and takes its ink when the answer stands under it. */
export function Window() {
  const covers = useMedia('(max-width: 83.75em)'), id = useId();
  const { box, thread, field, follow, words, question, said, busy, fresh, waiting, slow, offline, down, lang, dir, ask, close, startOver } = useConversation({ covers });
  const send = () => { if (!question.go()) field.current?.focus(); };
  return (
    <>
      {covers && <div className="as-behind" onClick={close} aria-hidden="true" />}
      <section ref={box} id="assistant" className="as easy" role="dialog" aria-modal={covers || undefined} aria-label={words.label} lang={lang} dir={dir}>
        <i className="as-wall" aria-hidden="true" />
        <header className="as-head"><h2>{words.title}</h2><button type="button" className="quiet" onClick={close}><X aria-hidden /> {words.close}</button></header>
        <div ref={thread} className="as-thread" {...follow}>
          {fresh ? (
            <div className="as-fresh">
              <p>{words.purpose}</p>
              <h3>{words.greeting}</h3>
              <ul>{words.suggestions.map((one) => <li key={one}><button type="button" onClick={() => ask(one)}>{one}</button></li>)}</ul>
              <Person words={words} />
            </div>
          ) : (
            <>
              {said.map((one, i) => <One key={one.id} one={one} asking={one.by === 'customer' && (Boolean(one.again) || (waiting && i === said.length - 1))} words={words} busy={busy} />)}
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

type Words = ReturnType<typeof useConversation>['words'];

function One({ one, asking, words, busy }: { one: Said; asking: boolean; words: Words; busy: boolean }) {
  if (one.by !== 'customer') return <div className={one.by === 'shop' ? 'as-answer as-shop' : 'as-answer'} aria-busy={one.writing || undefined}><Answer>{one.text}</Answer></div>;
  return (
    <div className="as-question" data-asking={asking || undefined} data-long={one.text.length > 90 || undefined}>
      <Question>{one.text}</Question>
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
