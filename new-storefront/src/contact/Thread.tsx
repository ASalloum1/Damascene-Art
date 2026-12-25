import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { Ref } from 'react';
import { useLang } from '../lib/lang';
import { Waiting } from '../parts/States';
import { ListenToOne } from './Listen';
import { Messages } from './Messages';
import { Missing } from './Parts';
import { Reply } from './Reply';
import type { Support } from './useContact';
import { useConversation, useNewestInSight } from './useConversation';
import { CONTACT_COPY } from './words/contact';

type Props = { open: NonNullable<Support['open']>; heading: Ref<HTMLHeadingElement>; onBack: (() => void) | null };
/** One conversation with the Support Team: what was said, and the reply. */
export function Thread({ open, heading, onBack }: Props) {
  const { lang } = useLang();
  const words = CONTACT_COPY[lang], thread = useConversation(open), { name, status, about, lastActive } = thread;
  const { messages, reply } = useNewestInSight(thread.count);
  return (
    <section className="ct-thread" aria-labelledby="ct-thread">
      {onBack && <BackToList onBack={onBack} />}
      <header>
        <h2 id="ct-thread" ref={heading} tabIndex={-1}><bdi>{name}</bdi></h2>
        <p className="ct-about"><span>{status}</span>{about && <span>{about}</span>}{lastActive && <span>{words.started}: <time dateTime={lastActive.iso}>{lastActive.text}</time></span>}</p>
      </header>
      {thread.justSent && <p className="ct-sent" role="status">{thread.justSent}</p>}
      {thread.problem && <Missing title={thread.problem} why={thread.why} onRetry={thread.retry} />}
      {thread.state === 'ready' ? <Messages box={messages} days={thread.days} photos={thread.photos} name={name} /> : thread.state === 'loading' && <Waiting text={words.loadingThread} rows={2} />}
      <p className="fine">{words.teamNote}</p>
      <Reply form={reply} replying={thread.replying} />
      <ListenToOne {...thread.listening} />
    </section>
  );
}

/** On a phone the list and what was opened from it take turns. */
export function BackToList({ onBack }: { onBack: () => void }) {
  const { lang } = useLang(), Back = lang === 'ar' ? ArrowRight : ArrowLeft;
  return <button type="button" className="link phone-only ct-back" onClick={onBack}><Back aria-hidden /> {CONTACT_COPY[lang].back}</button>;
}
