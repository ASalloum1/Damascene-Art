import { Plus } from 'lucide-react';
import { useLang } from '../lib/lang';
import { Waiting } from '../parts/States';
import { Missing } from './Parts';
import type { ConversationFacts, Support } from './useContact';
import { CONTACT_COPY } from './words/contact';

export function Conversations({ support }: { support: Support }) {
  const { lang } = useLang();
  const words = CONTACT_COPY[lang], { conversations, unread, problem, why, retry, open, place, startNew, openConversation } = support;
  return (
    <section className="ct-list" aria-labelledby="ct-list">
      <div className="ct-list-head">
        <h2 id="ct-list" ref={place('conversations')} tabIndex={-1}>{words.conversations}{unread > 0 && <> <bdi className="ct-count">{unread}</bdi></>}</h2>
        <button type="button" className="quiet" onClick={startNew}><Plus aria-hidden /> {words.newMessage}</button>
      </div>
      {problem && <Missing title={problem} why={why} onRetry={retry} />}
      {conversations?.length ? <ul className="ct-rows">{conversations.map((one) => <li key={one.id}><Row facts={one} open={one.id === open?.conversation.id} control={place(`open:${one.id}`)} onOpen={openConversation} /></li>)}</ul>
        : conversations ? <div className="ct-none"><p><strong>{words.noConversations}</strong></p><p>{words.noConversationsBody}</p></div>
        : !problem && <Waiting text={words.loadingList} />}
    </section>
  );
}

function Row({ facts: { id, name, status, about, last, lastActive, unread, unreadText }, open, control, onOpen }: { facts: ConversationFacts; open: boolean; control: (element: HTMLElement | null) => void; onOpen: (id: number) => void }) {
  return (
    <button ref={control} type="button" className="ct-row" data-unread={unread > 0 || undefined} aria-current={open || undefined} onClick={() => onOpen(id)}>
      <span className="ct-row-top"><strong><bdi>{name}</bdi></strong>{lastActive && <time dateTime={lastActive.iso}>{lastActive.text}</time>}</span>
      {last && <span className="ct-row-last"><span>{last.who}:</span> <bdi>{last.text}</bdi></span>}
      <span className="ct-row-end"><span>{status}</span>{about && <span>{about}</span>}{unread > 0 && <span className="ct-count"><span aria-hidden="true">{unread}</span><span className="sr">{unreadText}</span></span>}</span>
    </button>
  );
}
