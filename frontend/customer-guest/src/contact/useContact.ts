import { countWords } from '@shared/countWords.mjs';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { keptDraft } from '../account/draft';
import { useFocusNext } from '../account/useFocusNext';
import { errorText } from '../lib/answer';
import { useLang } from '../lib/lang';
import { connectRealtime } from '../lib/realtime';
import { useSession, type User } from '../lib/session';
import { useTitle } from '../lib/title';
import { originOf } from './origin';
import { aboutText, readable, stampOf, type Conversation, type LinkedRecord } from './support';
import { useConversations } from './useConversations';
import { LAST_ORIGIN } from './useNewMessage';
import { CONTACT_COPY } from './words/contact';
import { SUPPORT_ERRORS } from './words/errors';

/** The contact page: who came, and whether they are signed in. Sets the browser's title. A guest can read everything here but not write: `from` goes on the links to /login and /register. */
export function useContact() {
  const { lang } = useLang();
  const { user, state } = useSession();
  const { pathname, search } = useLocation();
  useTitle(CONTACT_COPY[lang].title);
  return { state: user ? 'customer' as const : state === 'asking' ? 'asking' as const : 'guest' as const, user, from: { from: `${pathname}${search}` } };
}

/**
 * The address says what is open, so a reload keeps it and Back returns to where it was opened from. `?product=42` asks
 * about a product, `?order=31` about an order, `?request=49` is about a custom order; `conversation` and `new` are added here.
 */
export function readAddress(search: string) {
  const query = new URLSearchParams(search);
  const number = (name: string) => { const value = query.get(name) ?? ''; return /^[1-9]\d*$/.test(value) ? Number(value) : null; };
  return { conversation: number('conversation'), asksNew: query.has('new'), product: number('product'), order: number('order'), request: number('request') };
}
/** `prepared` changes with every message that the assistant brings, so that a form that is open already takes it. */
type From = { from?: 'conversations'; prepared?: number } | null;

/** One conversation as it is named among the others. */
export type ConversationFacts = {
  id: number; name: string; closed: boolean; status: string;
  /** What it is about: «طلب #18». Null for a general question. */
  about: string | null;
  /** Which kind of record that is. Null for a general question. */
  kind: LinkedRecord['type'] | null;
  /** Its newest message, with who wrote it: «فريق الدعم». A message without words says that it is a photo. */
  last: { by: 'customer' | 'support_team'; who: string; text: string } | null;
  lastActive: { iso: string; text: string } | null;
  /** Messages that the customer has not seen. `unreadText` is '' without any. */
  unread: number; unreadText: string;
};
function factsOf({ id, subject, status, linked_record: record, last_message: last, last_message_at: at, unread_count: unread }: Conversation, lang: 'ar' | 'en'): ConversationFacts {
  const words = CONTACT_COPY[lang];
  return {
    id, name: readable(subject), closed: status === 'closed', status: status === 'closed' ? words.closed : words.open, about: record && aboutText(record, lang), kind: record?.type ?? null,
    last: last && { by: last.sender_role, who: last.sender_role === 'customer' ? words.you : words.supportTeam, text: last.body ? readable(last.body) : words.imageMessage },
    lastActive: at ? { iso: at, text: stampOf(at, lang) } : null, unread, unreadText: unread > 0 ? countWords('unreadMessage', unread, lang) : '',
  };
}

/** The customer's conversations with the Support Team: which one is open, or a new message. Mount it with `key={user.id}`. */
export function useSupport(user: User) {
  const { lang } = useLang();
  const words = CONTACT_COPY[lang];
  const { search, state } = useLocation(), navigate = useNavigate();
  const address = readAddress(search), { product, order, request } = address, origin = originOf(address);
  const { all, unread, failed, error, again, retry, keep, read } = useConversations();
  const [turn, setTurn] = useState(0);
  const [sent, setSent] = useState<Conversation | null>(null);
  const { place, focus } = useFocusNext<'conversations' | 'conversation' | 'new' | `open:${number}`>();

  // A custom order that already has a conversation opens it, and any other one starts a new message. That is decided once:
  // an answer that comes later takes nobody away from what they are writing.
  const [looked, setLooked] = useState<{ request: number; conversation: number | null } | null>(null);
  if (request && looked?.request !== request && (all || failed)) setLooked({ request, conversation: all?.find(({ linked_record: record }) => record?.type === 'special_order' && record.id === request)?.id ?? null });
  const looking = request !== null && looked?.request !== request;

  const wanted = address.conversation ?? (address.asksNew || !request ? null : looked?.request === request ? looked.conversation : null);
  const opened = (wanted && (all?.find(({ id }) => id === wanted) ?? (sent?.id === wanted ? sent : null))) || null;
  const known = all?.length ? 'conversations' as const : all ? 'new' as const : failed ? 'failed' as const : 'loading' as const;
  const showing = opened ? 'conversation' as const : wanted ? (known === 'conversations' || known === 'new' ? 'unknown' as const : known)
    : address.asksNew || (origin && !looking) ? 'new' as const : looking ? 'loading' as const : known;

  // The live connection, for as long as this customer is here.
  const { id: customer, broadcast_channel_key: channelKey = null } = user;
  const [ready, setReady] = useState(false), [connected, setConnected] = useState(false);
  const channel = ready ? channelKey : null;
  useEffect(() => {
    if (!channelKey) return;
    let here = true;
    connectRealtime(customer).then(() => { if (here) setReady(true); }, (reason: unknown) => console.error('useSupport.connect: no live connection, the page still asks when it is opened again', reason));
    return () => { here = false; };
  }, [customer, channelKey]);
  const catchUp = useCallback(() => { again(); setTurn((now) => now + 1); }, [again]);
  useEffect(() => {
    const seen = () => { if (document.visibilityState === 'visible') catchUp(); };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [catchUp]);
  const openId = opened?.id ?? null;
  const onRead = useCallback((id: number, left: number) => { read(id, left); again(); }, [read, again]);

  // One entry of the history for whatever is open, so that Back returns to the conversations at once.
  const go = (query: string) => {
    const inside = address.conversation !== null || address.asksNew;
    void navigate(`/contact${query && `?${query}`}`, { replace: inside, state: inside ? state : showing === 'conversations' ? { from: 'conversations' } : null, preventScrollReset: true });
  };
  const joined = (more: string) => [origin, more].filter(Boolean).join('&');
  const close = () => { if ((state as From)?.from === 'conversations') void navigate(-1); else void navigate('/contact', { preventScrollReset: true }); };

  // The keyboard goes with the eye: to what was opened, or back to where it was opened from. Browser Back does the same.
  const spot = address.conversation ? `open:${address.conversation}` as const : address.asksNew ? 'new' as const : 'conversations' as const, before = useRef<typeof spot>(spot);
  const arrive = useEffectEvent((from: typeof spot) => focus(spot.startsWith('open:') ? 'conversation' : spot === 'new' || showing === 'new' ? 'new' : from === 'new' ? 'conversations' : from));
  useEffect(() => { if (before.current !== spot) arrive(before.current); before.current = spot; }, [spot]);

  return {
    /**
     * `conversations`: nothing is open. `conversation`: `open` is. `new`: a new message, also for a customer who has none
     * yet. `unknown`: the address names a conversation that is not among theirs. `loading` and `failed` are about the
     * conversations; without them a new message can still be written.
     */
    showing,
    /** The last active first. Null while they are on their way, or when they did not arrive. */
    conversations: all?.map((one) => factsOf(one, lang)) ?? null,
    /** New messages in the conversations that are not open. */
    unread: Math.max(0, unread - (opened?.unread_count ?? 0)),
    /** The conversations did not arrive. Those that are here stay. */
    problem: failed ? words.listError : null, why: failed ? errorText(error, lang, SUPPORT_ERRORS.list) : null, retry,
    openConversation: (id: number) => { if (id !== address.conversation) go(joined(`conversation=${id}`)); },
    /** A message that was begun and not sent is opened again, with what it was about. */
    startNew: () => { if (showing !== 'new') go([origin || (keptDraft<string>(LAST_ORIGIN) ?? ''), 'new'].filter(Boolean).join('&')); },
    /** Back to the conversations. Null while there are none to go back to. */
    close: all?.length || failed ? close : null,
    /** Refs that take the focus: `conversations`, `conversation` and `new` on their headings (with `tabIndex={-1}`), `open:12` on the control that opens conversation 12. */
    place,
    /** For `useConversation`, mounted with `key={open.conversation.id}` while there is one. */
    open: opened && { conversation: opened, justSent: sent?.id === openId, turn, channel, keep, onRead, again, catchUp, facts: factsOf(opened, lang) },
    /** For `useNewMessage`, mounted with `key={writing.key}` while `showing` is `new`. */
    writing: {
      key: `${origin}:${(state as From)?.prepared ?? ''}`, origin, product, order, request,
      onSent: (conversation: Conversation) => { setSent(conversation); keep(conversation); again(); void navigate(`/contact?conversation=${conversation.id}`, { replace: address.asksNew, state: address.asksNew ? state : null, preventScrollReset: true }); },
    },
    /** For `<ListenToAll>`, once on the page. */
    listening: { channel, onChange: (id: number) => { if (id === openId) catchUp(); else again(); }, onMissed: catchUp, onConnected: setConnected },
    /** Whether answers arrive by themselves. Null without a live connection: then the page asks whenever it is looked at again. */
    live: channel ? { on: connected, text: connected ? words.live : words.connecting } : null,
  };
}
export type Support = ReturnType<typeof useSupport>;
