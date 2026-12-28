import { useEffect, useRef, useState } from 'react';
import { errorText } from '../lib/answer';
import { timeOf } from '../lib/date';
import { useLang } from '../lib/lang';
import { calm } from '../lib/near';
import { groupDay, readable, type Heard, type Message } from './support';
import type { Support } from './useContact';
import { useThread } from './useThread';
import { CONTACT_COPY } from './words/contact';
import { SUPPORT_ERRORS } from './words/errors';

/** `text` keeps the line breaks that were typed (`white-space: pre-line`) and is null for a photo alone. `photos` are indexes into `photos` of the conversation. */
export type SaidMessage = { id: number; by: 'customer' | 'support_team'; who: string; text: string | null; at: { iso: string; text: string }; photos: { index: number; address: string }[] };

/** One conversation with the Support Team. What arrives while it is open and in sight is marked as read. */
export function useConversation({ conversation, justSent, turn, channel, keep, onRead, again, catchUp, facts }: NonNullable<Support['open']>) {
  const { lang } = useLang();
  const words = CONTACT_COPY[lang], { id } = conversation;
  const { messages, failed, error, retry, add, markRead } = useThread({ id, turn, onConversation: keep, onRead });
  const hear = ({ message, status }: Heard) => {
    if (!message || message.conversation_id !== id) return;
    add(message);
    keep({ ...conversation, status: status ?? conversation.status, last_message: message, last_message_at: message.created_at });
    if (message.sender_role === 'support_team') markRead(message.id);
    again();
  };
  const photos = (messages ?? []).flatMap(({ attachments }) => attachments.map(({ url }) => url));
  const days: { day: string; messages: SaidMessage[] }[] = [];
  for (const { id: message, sender_role: by, body, created_at: at, attachments } of messages ?? []) {
    const day = groupDay(at, lang);
    if (days.at(-1)?.day !== day) days.push({ day, messages: [] });
    days.at(-1)!.messages.push({ id: message, by, who: by === 'customer' ? words.you : words.supportTeam, text: body ? readable(body) : null, at: { iso: at, text: timeOf(at, lang) }, photos: attachments.map(({ url }) => ({ index: photos.indexOf(url), address: url })) });
  }
  return {
    ...facts,
    /** The message that opened this conversation has just been sent: for a status. */
    justSent: justSent ? words.sent : null,
    state: messages ? 'ready' as const : failed ? 'failed' as const : 'loading' as const,
    /** The messages did not arrive. Those that are here stay. */
    problem: failed ? words.threadError : null, why: failed ? errorText(error, lang, SUPPORT_ERRORS.thread) : null, retry,
    /** The oldest day first, and the oldest message first in each: «اليوم», «أمس», «16 كانون الأول 2026». */
    days, count: messages?.length ?? 0,
    /** Every photo of the conversation, for a viewer. */
    photos,
    /** For `<ListenToOne>`, once while the conversation is open. */
    listening: { channel, conversation: id, onMessage: hear, onMissed: catchUp },
    /** For `useReply`. */
    replying: { conversation: id, closed: facts.closed, onSent: (message: Message, changed: typeof conversation) => { add(message); keep(changed); again(); } },
  };
}

/**
 * Keeps the newest message in sight: when the conversation opens and with each message after that. `messages` is the ref of
 * the element that scrolls (`overflow-y: auto`), with all of them in one element inside it; `reply` of the form that follows. Whoever has gone up to
 * read something older is not pulled away from it by an answer: `below` is then what leads down to it. What they send
 * themselves (`mine`) is always shown.
 */
export function useNewestInSight(count: number, mine: boolean) {
  const messages = useRef<HTMLDivElement>(null), reply = useRef<HTMLFormElement>(null);
  const seen = useRef(0), atEnd = useRef(true);
  const [waits, setWaits] = useState(false);
  const goDown = () => { const box = messages.current; if (box) box.scrollTop = box.scrollHeight; };
  useEffect(() => {
    const box = messages.current;
    if (!box) return;
    let before = 0;
    // Only going up leaves the end: a photo that takes its place later moves nobody.
    const moved = () => {
      if (box.scrollHeight - box.scrollTop - box.clientHeight < 60) { atEnd.current = true; setWaits(false); } else if (box.scrollTop < before) atEnd.current = false;
      before = box.scrollTop;
    };
    box.addEventListener('scroll', moved, { passive: true });
    // The field under the messages grows while a long answer is typed, and the newest message stays over it.
    const grown = new ResizeObserver(() => { if (atEnd.current) box.scrollTop = box.scrollHeight; });
    for (const one of [box, box.firstElementChild]) if (one) grown.observe(one);
    return () => { box.removeEventListener('scroll', moved); grown.disconnect(); };
  }, []);
  useEffect(() => {
    if (!count || count === seen.current) return;
    const first = seen.current === 0;
    seen.current = count;
    if (first || mine || atEnd.current) goDown(); else setWaits(true);
    // Opened: the place where the answer is written comes into sight too. Later messages leave the page where it is.
    if (first) reply.current?.parentElement?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' });
  }, [count, mine]);
  return { messages, reply, below: waits ? () => { goDown(); setWaits(false); } : null };
}
