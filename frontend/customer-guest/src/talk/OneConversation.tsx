import { MessageCircle, Phone } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { ListenToOne } from '../contact/Listen';
import type { Support } from '../contact/useContact';
import { useConversation, useNewestInSight } from '../contact/useConversation';
import { useReply } from '../contact/useReply';
import { waysToReach } from '../contact/ways';
import { CONTACT_COPY } from '../contact/words/contact';
import { useLang } from '../lib/lang';
import { Kind } from './Conversations';
import { Answer, Letters } from './Letters';

/** One conversation, made to be sat with for an hour: its name on one line, the messages scroll in their own calm place, and the answer is written under them without the page ever moving. `alone`: nothing else is on the page. */
export function OneConversation({ open, heading, alone, leave, startNew }: { open: NonNullable<Support['open']>; heading: Ref<HTMLHeadingElement>; alone: boolean; leave: ReactNode; startNew: () => void }) {
  const { t, lang } = useLang(), words = CONTACT_COPY[lang], { whatsapp, phone } = waysToReach(lang), Title = alone ? 'h1' : 'h2';
  const talk = useConversation(open), reply = useReply(talk.replying), last = talk.days.at(-1)?.messages.at(-1), about = talk.about !== talk.name && talk.about;
  const { messages, reply: form, below } = useNewestInSight(talk.count, last?.by === 'customer');
  const ways = [[whatsapp.href, t('راسلنا على واتساب', 'Message us on WhatsApp'), <MessageCircle key="w" aria-hidden />], [phone.href, t('اتصل بنا', 'Call us'), <Phone key="p" aria-hidden />]] as const;
  return (
    <>
      <ListenToOne {...talk.listening} />
      {leave}
      <div className="tk-card" data-talk>
        <header>
          <Kind of={talk.kind} />
          <div>
            <Title ref={heading} tabIndex={-1}><bdi>{talk.name}</bdi></Title>
            <p>{about && <bdi>{about}</bdi>}{about && talk.closed && t('، ', ', ')}{talk.closed ? t('محادثة مغلقة', about ? 'closed conversation' : 'Closed conversation') : !about && t('مع فريق الدعم', 'With the Support Team')}</p>
          </div>
          {ways.map(([href, name, sign]) => <a key={href} className="tk-icon" href={href} aria-label={name} title={name} {...(href === whatsapp.href ? { target: '_blank', rel: 'noreferrer' } : {})}>{sign}</a>)}
        </header>
        {talk.justSent && <p className="tk-note" role="status">{talk.justSent}</p>}
        <Letters talk={talk} place={messages} below={below}>
          {talk.state === 'loading' && <div className="tk-coming" data-letters role="status"><span className="sr">{words.loadingThread}</span><i /><i /></div>}
          {talk.problem && <div className="tk-say" role="alert"><p><strong>{talk.problem}</strong></p><p>{talk.why}</p><button type="button" className="outline" onClick={talk.retry}>{words.retry}</button></div>}
        </Letters>
        <Answer reply={reply} form={form} startNew={<button type="button" className="link" onClick={startNew}>{words.newMessage}</button>} />
      </div>
    </>
  );
}
