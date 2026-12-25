import { CircleAlert, RotateCcw, SendHorizontal, Square, Timer, X } from 'lucide-react';
import { useRef, useSyncExternalStore } from 'react';
import { calm } from '../lib/near';
import { Answer, Question } from './Said';
import { useConversation, type Said } from './useConversation';
import type { Words } from './words';

const WARN_AT = 480;

/** Under this width the window covers the page: nothing behind it can be reached. */
const small = matchMedia('(max-width: 1023px)');
const useSmall = () => useSyncExternalStore((listener) => { small.addEventListener('change', listener); return () => small.removeEventListener('change', listener); }, () => small.matches);

export function Chat() {
  const covers = useSmall(), chat = useConversation({ covers }), { box, thread, field, words, question, busy, offline } = chat;
  const frame = useRef<HTMLDivElement>(null);
  const tried = (sent: boolean) => { if (!sent && question.over && !calm()) frame.current?.animate({ translate: ['0', '-7px', '6px', '-4px', '2px', '0'] }, 320); };
  return (
    <>
      {covers && <div className="chat-behind" onClick={chat.close} aria-hidden="true" />}
      <section className="chat" id="assistant" ref={box} role="dialog" aria-modal={covers || undefined} aria-label={words.label} lang={chat.lang} dir={chat.dir}>
        <header className="chat-head">
          <div><h2>{words.title}</h2>{!offline && !chat.down && <p>{words.available}</p>}</div>
          <button type="button" className="icon" onClick={chat.startOver} disabled={chat.fresh} aria-label={words.clear} title={words.clear}><RotateCcw aria-hidden /></button>
          <button type="button" className="icon" onClick={chat.close} aria-label={words.close} title={words.close}><X aria-hidden /></button>
        </header>
        {chat.fresh ? (
          <div className="chat-list chat-welcome">
            <h3>{words.greeting} <bdi lang="en" translate="no">Damascene Art</bdi></h3>
            <p>{words.purpose}</p>
            <ul>{words.suggestions.map((one) => <li key={one}><button type="button" onClick={() => chat.ask(one)}>{one}</button></li>)}</ul>
          </div>
        ) : (
          <div className="chat-list" ref={thread} {...chat.follow}>
            {chat.said.map((one) => <Message key={one.id} said={one} busy={busy} words={words} />)}
            {chat.waiting && <div className="say"><div className="say-words say-dots" role="status" aria-label={words.typing}><i /><i /><i /></div></div>}
            {chat.slow && <p className="chat-slow" role="status"><Timer aria-hidden /> {words.slow}</p>}
          </div>
        )}
        <div className="chat-write">
          <div className="chat-field" ref={frame} data-over={question.over || undefined}>
            <textarea ref={field} rows={1} dir={question.text ? 'auto' : undefined} value={question.text} onChange={question.type} onKeyDown={(event) => tried(question.keys(event))}
              aria-label={words.question} aria-invalid={question.over || undefined} aria-describedby="assistant-hint assistant-count" placeholder={offline ? words.offlinePlaceholder : words.placeholder} />
            <button type="button" className="round" onClick={() => tried(question.go())} disabled={!busy && !question.ready} aria-label={busy ? words.stop : words.send}>{busy ? <Square aria-hidden fill="currentColor" /> : <SendHorizontal aria-hidden />}</button>
          </div>
          <div className="chat-under"><span id="assistant-hint" role="status">{question.problem ?? words.hint}</span><bdi dir="ltr" id="assistant-count" data-warn={question.length >= WARN_AT || undefined}>{question.length}/{question.most}</bdi></div>
        </div>
      </section>
    </>
  );
}

function Message({ said: { by, text, writing, again }, busy, words }: { said: Said; busy: boolean; words: Words }) {
  // The message that got no answer is itself the button that sends it again, so it holds no links.
  if (again) return (
    <div className="say" data-mine>
      <button type="button" className="say-again" onClick={again} disabled={busy} aria-label={words.resendLabel(text)}>
        <span className="say-words" dir="auto">{text}</span>
        <span className="say-lost" aria-hidden="true"><CircleAlert /> {words.notSent}</span>
      </button>
    </div>
  );
  return (
    <div className="say" data-mine={by === 'customer' || undefined} role={by === 'shop' ? 'status' : undefined}>
      <div className="say-words" aria-busy={writing || undefined}>{by === 'customer' ? <Question>{text}</Question> : <Answer>{text}</Answer>}</div>
    </div>
  );
}
