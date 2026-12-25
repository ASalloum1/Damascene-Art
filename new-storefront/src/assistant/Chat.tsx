import { RotateCcw, SendHorizontal, Square, Timer, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { useLang } from '../lib/lang';
import { calm } from '../lib/near';
import { useToast } from '../lib/toast';
import { clear, MOST, send, setDraft, stop, useChat, type Message as Written } from './chat';
import { Message } from './Message';
import { closeAssistant } from './open';
import { wordsOf, type Words } from './words';

const SLOW = 10_000, WARN_AT = 480;

/** Under this width the window covers the page: nothing behind it can be reached. */
const small = matchMedia('(max-width: 1023px)');
const useSmall = () => useSyncExternalStore((listener) => { small.addEventListener('change', listener); return () => small.removeEventListener('change', listener); }, () => small.matches);

function useSheet(box: React.RefObject<HTMLElement | null>, covers: boolean) {
  // The keyboard goes to the text field, and back to the button of the assistant when the window closes, unless it has moved on already.
  useLayoutEffect(() => {
    const window = box.current, before = document.activeElement;
    const soon = requestAnimationFrame(() => window?.querySelector('textarea')?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(soon);
      if (document.activeElement !== document.body && !window?.contains(document.activeElement)) return;
      const back = document.getElementById('assistant-button') ?? before;
      if (back instanceof HTMLElement) back.focus({ preventScroll: true });
    };
  }, [box]);

  useEffect(() => {
    const keys = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) closeAssistant();
      if (event.key !== 'Tab' || !covers || !box.current) return;
      const all = [...box.current.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), textarea:not(:disabled)')], first = all[0], last = all.at(-1);
      const at = document.activeElement, outside = !box.current.contains(at);
      if (event.shiftKey ? at === first || outside : at === last || outside) { event.preventDefault(); (event.shiftKey ? last : first)?.focus(); }
    };
    document.addEventListener('keydown', keys);
    return () => document.removeEventListener('keydown', keys);
  }, [box, covers]);

  // On a phone the page behind stays where it is, and the window ends above the keyboard of the screen.
  useEffect(() => {
    if (!covers) return;
    const { style } = document.documentElement, was = style.overflow, sheet = box.current, seen = visualViewport;
    style.overflow = 'hidden';
    const fit = () => { sheet?.style.setProperty('--seen', `${seen!.height}px`); sheet?.style.setProperty('--from', `${seen!.offsetTop}px`); };
    seen?.addEventListener('resize', fit);
    seen?.addEventListener('scroll', fit);
    return () => { style.overflow = was; seen?.removeEventListener('resize', fit); seen?.removeEventListener('scroll', fit); };
  }, [box, covers]);
}

/** A failed answer and a lost connection are toasts, which only inform: the message itself sends again. They go when the reason goes, or with the window. */
function useNotice(text: string | null, kind: 'error' | 'info', key: string | null) {
  const say = useToast();
  useEffect(() => (text ? say({ text, kind, lasts: 0 }) : undefined), [say, text, kind, key]);
}

export function Chat() {
  const { lang, dir } = useLang(), words = wordsOf(lang), box = useRef<HTMLElement>(null), covers = useSmall();
  const { messages, status, offline } = useChat();
  useSheet(box, covers);
  const last = messages.at(-1), failed = status === 'error' || status === 'down' ? last?.error?.kind : undefined;
  useNotice(!failed ? null : status === 'down' ? words.banners.service_down : words.errors[failed] ?? words.fallbackError, 'error', failed ? last!.id : null);
  useNotice(offline ? words.banners.offline : null, 'info', null);
  return (
    <>
      {covers && <div className="chat-behind" onClick={closeAssistant} aria-hidden="true" />}
      <section className="chat" id="assistant" ref={box} role="dialog" aria-modal={covers || undefined} aria-label={words.dialogLabel} lang={lang} dir={dir}>
        <header className="chat-head">
          <div><h2>{words.title}</h2>{!offline && status !== 'down' && <p>{words.subtitle}</p>}</div>
          <button type="button" className="icon" onClick={() => { clear(); box.current?.querySelector('textarea')?.focus(); }} disabled={!messages.length} aria-label={words.clear} title={words.clear}><RotateCcw aria-hidden /></button>
          <button type="button" className="icon" onClick={closeAssistant} aria-label={words.close} title={words.close}><X aria-hidden /></button>
        </header>
        {messages.length ? <Thread messages={messages} status={status} words={words} /> : <Welcome words={words} />}
        <Composer words={words} />
      </section>
    </>
  );
}

function Welcome({ words }: { words: Words }) {
  return (
    <div className="chat-list chat-welcome">
      <h3>{words.emptyGreeting} <bdi lang="en" translate="no">Damascene Art</bdi></h3>
      <p>{words.emptyBody}</p>
      <ul>{words.suggestions.map((question) => <li key={question}><button type="button" onClick={() => send(question)}>{question}</button></li>)}</ul>
    </div>
  );
}

function Thread({ messages, status, words }: { messages: Written[]; status: string; words: Words }) {
  const list = useRef<HTMLDivElement>(null), atEnd = useRef(true);
  const waiting = status === 'sending', writing = status === 'writing' ? messages.at(-1)?.id : undefined;
  // New words are followed as long as the reader is at the end; who has scrolled up to read is left alone.
  useLayoutEffect(() => { const box = list.current; if (box && atEnd.current) box.scrollTop = box.scrollHeight; });
  return (
    <div className="chat-list" ref={list} aria-live="polite" aria-relevant="additions" tabIndex={-1} onScroll={({ currentTarget: box }) => { atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight <= 80; }}>
      {messages.map((one, i) => (one.error || (one.role === 'assistant' && !one.content) ? null : (
        <Message key={one.id} message={one} writing={one.id === writing} notSent={one.role === 'user' && Boolean(messages[i + 1]?.error)} waiting={waiting || writing !== undefined} words={words} />
      )))}
      {waiting && <Waiting words={words} />}
    </div>
  );
}

function Waiting({ words }: { words: Words }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setSlow(true), SLOW); return () => clearTimeout(timer); }, []);
  return (
    <>
      <div className="say"><div className="say-words say-dots" role="status" aria-label={words.typing}><i /><i /><i /></div></div>
      {slow && <p className="chat-slow" role="status"><Timer aria-hidden /> {words.slow}</p>}
    </>
  );
}

function Composer({ words }: { words: Words }) {
  const { draft, status, offline } = useChat(), field = useRef<HTMLDivElement>(null);
  const waiting = status === 'sending' || status === 'writing', over = draft.length > MOST;
  const go = () => { if (waiting) stop(); else if (!over) send(); else if (!calm()) field.current?.animate({ translate: ['0', '-7px', '6px', '-4px', '2px', '0'] }, 320); };
  const keys = (event: KeyboardEvent) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); go(); } };
  return (
    <div className="chat-write">
      <div className="chat-field" ref={field} data-over={over || undefined}>
        <textarea rows={1} dir={draft ? 'auto' : undefined} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={keys} disabled={offline}
          aria-label={words.inputLabel} aria-invalid={over || undefined} aria-describedby="assistant-count" placeholder={offline ? words.offlinePlaceholder : words.placeholder} />
        <button type="button" className="round" onClick={go} disabled={!waiting && (offline || over || !draft.trim())} aria-label={waiting ? words.stop : words.send}>{waiting ? <Square aria-hidden fill="currentColor" /> : <SendHorizontal aria-hidden />}</button>
      </div>
      <div className="chat-under"><span>{words.hint}</span><bdi dir="ltr" id="assistant-count" data-warn={draft.length >= WARN_AT || undefined}>{draft.length}/{MOST}</bdi></div>
    </div>
  );
}
