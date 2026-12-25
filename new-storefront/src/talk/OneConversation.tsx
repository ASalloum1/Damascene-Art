import type { ReactNode, Ref } from 'react';
import { ListenToOne } from '../contact/Listen';
import type { Support } from '../contact/useContact';
import { useConversation, useNewestInSight } from '../contact/useConversation';
import { useReply } from '../contact/useReply';
import { CONTACT_COPY } from '../contact/words/contact';
import { useLang } from '../lib/lang';
import { Answer, Letters } from './Letters';

/** One conversation, read like letters between two people. It opens at the newest one, with the place to answer below it. */
export function OneConversation({ open, heading, leave, startNew }: { open: NonNullable<Support['open']>; heading: Ref<HTMLHeadingElement>; leave: ReactNode; startNew: () => void }) {
  const { t, lang } = useLang(), words = CONTACT_COPY[lang];
  const talk = useConversation(open), reply = useReply(talk.replying), { messages, reply: form } = useNewestInSight(talk.count);
  const last = talk.days.at(-1)?.messages.at(-1);
  return (
    <div className="tk-one">
      <ListenToOne {...talk.listening} />
      <header>
        {leave}
        <h1 ref={heading} tabIndex={-1} data-long={talk.name.length > 40 || undefined} dir="auto">{talk.name}</h1>
        <p>{talk.about && <><bdi>{talk.about}</bdi>{t('، ', ', ')}</>}{t('محادثة ', '')}{talk.about ? talk.status.toLowerCase() : talk.status}{t('.', ' conversation.')} {words.teamNote}</p>
      </header>
      {talk.justSent && <p className="tk-note" role="status">{talk.justSent}</p>}
      {talk.state === 'loading' && <div className="tk-coming" data-letters role="status"><span className="sr">{words.loadingThread}</span><i /><i /></div>}
      {talk.problem && <div className="tk-say" role="alert"><p><strong>{talk.problem}</strong></p><p>{talk.why}</p><button type="button" className="outline" onClick={talk.retry}>{words.retry}</button></div>}
      <Letters talk={talk} place={messages} />
      <Answer reply={reply} form={form} turn={!talk.closed && last?.by === 'support_team'} />
      <p className="tk-both tk-end">{leave}{talk.closed && <button type="button" className="link" onClick={startNew}>{words.newMessage}</button>}</p>
    </div>
  );
}
