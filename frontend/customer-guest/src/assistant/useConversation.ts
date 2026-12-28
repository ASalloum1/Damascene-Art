import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type UIEvent } from 'react';
import { useLocation } from 'react-router';
import { useLang } from '../lib/lang';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import { askAgain, beginDraft, canAskAgain, clear, MOST, resend, send, setDraft, setPicture, stop, useChat, type Message } from './chat';
import { closeAssistant, useAskedProduct } from './open';
import { wordsOf } from './words';

/** The id of the control that opens the assistant. The focus goes back to it when nothing else is left to go to. */
export const OPENER = 'assistant-button';
const SLOW = 10_000;
const REACHABLE = 'a[href], button:not(:disabled), textarea:not(:disabled)';

/** One thing that was said. `shop`: the site itself says something about the conversation. */
export type Said = {
  id: string; by: 'customer' | 'assistant' | 'shop'; text: string;
  /** The answer is still being written, letter by letter. */
  writing: boolean;
  /** The question got no answer: `again` sends it once more, at the end. Undefined for everything else. */
  again?: () => void;
  /** The answer was that the customer has to sign in first, and now they have: asks the same question once more. Undefined for everything else. */
  askNow?: () => void;
  /** Keeps what the customer did on the card of the picture. */
  draw: (fields: Parameters<typeof setPicture>[1]) => void;
} & Pick<Message, 'products' | 'also' | 'orders' | 'signIn' | 'person' | 'picture'>;

/**
 * The open assistant. `covers`: its window hides the page (on a phone), so the page behind stays still and the keyboard
 * stays inside; next to the page it does neither. The conversation itself lives in chat.ts and goes on while the window is closed.
 */
export function useConversation({ covers }: { covers: boolean }) {
  const { lang, dir } = useLang(), words = wordsOf(lang), { messages, status, offline, draft } = useChat();
  const box = useRef<HTMLElement>(null), field = useRef<HTMLTextAreaElement>(null), thread = useRef<HTMLDivElement>(null), atEnd = useRef(true);
  const waiting = status === 'sending', writing = status === 'writing' ? messages.at(-1)?.id : undefined, busy = waiting || writing !== undefined;
  const slow = useSlow(waiting ? messages.at(-1)?.id ?? null : null);
  const product = useAskedProduct();
  useKeyboard(box, field, covers);
  useCover(box, covers);
  useWayOut(covers);
  // From the page of a product the question begins with its name, so the assistant knows which one is meant.
  useEffect(() => {
    if (!product) return;
    field.current?.focus({ preventScroll: true });
    return beginDraft(words.about(product));
  }, [product, words]);

  const last = messages.at(-1), failed = status === 'error' || status === 'down' ? last?.error?.kind : undefined;
  useNotice(!failed ? null : status === 'down' ? words.state.down : words.errors[failed] ?? words.errors.other, 'error', failed ? last!.id : null);
  useNotice(offline ? words.state.offline : null, 'info', null);

  // New words are followed as long as the reader is at the end; who has gone back to read is left alone.
  useLayoutEffect(() => { const here = thread.current; if (here && atEnd.current && messages.length) here.scrollTop = here.scrollHeight; });

  const signedIn = useSession().state === 'in', comes = () => { atEnd.current = true; thread.current?.focus(); };
  const said: Said[] = messages.flatMap((one, i) => (one.error || (one.role === 'assistant' && !one.content) ? [] : [{
    id: one.id, by: one.role === 'user' ? 'customer' as const : one.role === 'system' ? 'shop' as const : 'assistant' as const, text: one.content, writing: one.id === writing, products: one.products, also: one.also, orders: one.orders, signIn: one.signIn, person: one.person, picture: one.picture,
    draw: (fields) => setPicture(one.id, fields),
    again: one.role === 'user' && messages[i + 1]?.error ? () => { comes(); resend(one.id); } : undefined,
    askNow: one === last && canAskAgain(one) && signedIn && !busy ? () => { comes(); askAgain(one.id); } : undefined,
  }]));
  const over = draft.length > MOST;
  /** Sends what is typed, or stops while an answer is on its way. False: nothing could be sent, `problem` says why. */
  const go = () => {
    if (busy) { stop(); return true; }
    if (over || offline || !draft.trim()) return false;
    atEnd.current = true;
    send();
    return true;
  };
  return {
    words, lang, dir, box, thread, said, waiting, slow, busy, offline,
    /** Three attempts in a row reached no assistant: the moment to offer a person. */
    down: status === 'down',
    /** Nothing has been said yet. */
    fresh: !messages.length,
    /** On whatever holds the conversation and scrolls, together with `ref={thread}`. */
    follow: { tabIndex: -1, 'aria-live': 'polite' as const, 'aria-relevant': 'additions' as const, onScroll: ({ currentTarget: here }: UIEvent<HTMLElement>) => { atEnd.current = here.scrollHeight - here.scrollTop - here.clientHeight <= 80; } },
    ask: (question: string) => { atEnd.current = true; send(question); field.current?.focus({ preventScroll: true }); },
    close: closeAssistant,
    /** Forgets everything that was said, at once. */
    startOver: () => { clear(); field.current?.focus(); },
    field,
    question: {
      text: draft, length: draft.length, most: MOST, over, go,
      type: (event: ChangeEvent<HTMLTextAreaElement>) => setDraft(event.target.value),
      /** Enter sends, Shift + Enter begins a new line. */
      keys: (event: KeyboardEvent) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); return go(); } return true; },
      ready: !busy && !offline && !over && Boolean(draft.trim()),
      problem: over ? words.errors.too_long : null,
    },
  };
}

/** True once an answer takes unusually long. */
function useSlow(id: string | null) {
  const [slow, setSlow] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    const timer = setTimeout(() => setSlow(id), SLOW);
    return () => clearTimeout(timer);
  }, [id]);
  return id !== null && slow === id;
}

/** A failed answer and a lost connection are toasts, which only inform. They go when the reason goes, or with the window. */
function useNotice(text: string | null, kind: 'error' | 'info', key: string | null) {
  const say = useToast();
  useEffect(() => (text ? say({ text, kind, lasts: 0 }) : undefined), [say, text, kind, key]);
}

/** The focus goes to the question, and back to where it came from; Escape closes; Tab stays inside while the page is covered. */
function useKeyboard(box: React.RefObject<HTMLElement | null>, field: React.RefObject<HTMLElement | null>, covers: boolean) {
  useLayoutEffect(() => {
    const inside = box.current, before = document.activeElement;
    const soon = requestAnimationFrame(() => field.current?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(soon);
      // The focus has moved on already, to something the customer pressed.
      if (document.activeElement !== document.body && !inside?.contains(document.activeElement)) return;
      const back = before instanceof HTMLElement && before !== document.body && before.isConnected ? before : document.getElementById(OPENER);
      back?.focus({ preventScroll: true });
    };
  }, [box, field]);
  useEffect(() => {
    const keys = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) closeAssistant();
      if (event.key !== 'Tab' || !covers || !box.current) return;
      const all = [...box.current.querySelectorAll<HTMLElement>(REACHABLE)], first = all[0], last = all.at(-1);
      const at = document.activeElement, outside = !box.current.contains(at);
      if (event.shiftKey ? at === first || outside : at === last || outside) { event.preventDefault(); (event.shiftKey ? last : first)?.focus(); }
    };
    document.addEventListener('keydown', keys);
    return () => document.removeEventListener('keydown', keys);
  }, [box, covers]);
}

/** Another page closes the window by itself (useAssistant). One that leads to the page behind it would stay hidden there: a link to it, or a form that begins anew. */
function useWayOut(covers: boolean) {
  const { key } = useLocation(), last = useRef(key);
  useEffect(() => {
    if (last.current === key) return;
    last.current = key;
    if (covers) closeAssistant();
  }, [key, covers]);
}

/** While the window covers the page, the page stays where it is. `--seen` and `--from` say how much of the screen the keyboard of a phone leaves, and from where. */
function useCover(box: React.RefObject<HTMLElement | null>, covers: boolean) {
  useEffect(() => {
    if (!covers) return;
    const { style } = document.documentElement, was = style.overflow, here = box.current, seen = visualViewport;
    style.overflow = 'hidden';
    const fit = () => { here?.style.setProperty('--seen', `${seen!.height}px`); here?.style.setProperty('--from', `${seen!.offsetTop}px`); };
    seen?.addEventListener('resize', fit);
    seen?.addEventListener('scroll', fit);
    return () => { style.overflow = was; seen?.removeEventListener('resize', fit); seen?.removeEventListener('scroll', fit); };
  }, [box, covers]);
}
