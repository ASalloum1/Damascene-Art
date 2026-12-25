import { ArrowLeft, ArrowRight } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { errorText } from '../lib/answer';
import { useLang } from '../lib/lang';
import { Waiting } from '../parts/States';
import type { Heard } from './Live';
import { Messages } from './Messages';
import { About, Missing, Status } from './Parts';
import { Reply } from './Reply';
import { readable, stampOf, type Conversation } from './support';
import { useThread } from './useThread';
import { CONTACT_COPY } from './words/contact';
import { SUPPORT_ERRORS } from './words/errors';

const LiveThread = lazy(() => import('./Live').then((live) => ({ default: live.LiveThread })));

type Props = {
  conversation: Conversation; turn: number;
  /** It was opened by the message that the customer has just sent. */
  sent: boolean;
  /** The customer's private channel, once the live connection is there. */
  channel: string | null;
  onConversation: (conversation: Conversation) => void; onRead: (id: number, unread: number) => void;
  /** Asks for the list again. */
  onChanged: () => void; onMissed: () => void; onBack: () => void;
};
/** One conversation with the Support Team: what was said, and the reply. */
export function Thread({ conversation, turn, sent, channel, onConversation, onRead, onChanged, onMissed, onBack }: Props) {
  const { lang } = useLang();
  const words = CONTACT_COPY[lang], { id, linked_record: record } = conversation;
  const { messages, failed, error, retry, add, markRead } = useThread({ id, turn, onConversation, onRead });
  const hear = ({ message, status }: Heard) => {
    if (!message || message.conversation_id !== id) return;
    add(message);
    onConversation({ ...conversation, status: status ?? conversation.status, last_message: message, last_message_at: message.created_at });
    if (message.sender_role === 'support_team') markRead(message.id);
    onChanged();
  };
  return (
    <section className="ct-thread" aria-labelledby="ct-thread">
      <BackToList onBack={onBack} />
      <header>
        <h2 id="ct-thread" tabIndex={-1}><bdi>{readable(conversation.subject)}</bdi></h2>
        <p className="ct-about"><Status of={conversation.status} />{record && <About record={record} />}<span>{words.started}: <time dateTime={conversation.last_message_at ?? undefined}>{stampOf(conversation.last_message_at, lang)}</time></span></p>
      </header>
      {sent && <p className="ct-sent" role="status">{words.sent}</p>}
      {failed && <Missing title={words.threadError} why={errorText(error, lang, SUPPORT_ERRORS.thread)} onRetry={retry} />}
      {messages ? <Messages messages={messages} name={conversation.subject} /> : !failed && <Waiting text={words.loadingThread} rows={2} />}
      <p className="fine">{words.teamNote}</p>
      <Reply conversation={id} closed={conversation.status === 'closed'} onSent={(message, changed) => { add(message); onConversation(changed); onChanged(); }} />
      {channel && <Suspense fallback={null}><LiveThread channel={channel} conversation={id} onMessage={hear} onMissed={onMissed} /></Suspense>}
    </section>
  );
}

/** On a phone the list and what was opened from it take turns. */
export function BackToList({ onBack }: { onBack: () => void }) {
  const { lang } = useLang(), Back = lang === 'ar' ? ArrowRight : ArrowLeft;
  return <button type="button" className="link phone-only ct-back" onClick={onBack}><Back aria-hidden /> {CONTACT_COPY[lang].back}</button>;
}
