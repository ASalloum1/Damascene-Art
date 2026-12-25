import { useEffect, useRef } from 'react';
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
 * the element that holds them, `reply` of the form that follows. When the messages scroll in an element of their own, that
 * one scrolls and the page stays; otherwise the page goes to the reply.
 */
export function useNewestInSight(count: number) {
  const messages = useRef<HTMLDivElement>(null), reply = useRef<HTMLFormElement>(null);
  const seen = useRef(false);
  useEffect(() => {
    const box = messages.current, end = reply.current;
    if (!count || !box) return;
    if (getComputedStyle(box).overflowY !== 'auto') end?.scrollIntoView({ block: 'end', behavior: 'instant' });
    else {
      box.scrollTop = box.scrollHeight;
      // Opened: the reply comes into sight too. Later messages leave the page where it is.
      if (!seen.current) end?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' });
    }
    seen.current = true;
  }, [count]);
  return { messages, reply };
}
