import { Plus } from 'lucide-react';
import { errorText } from '../lib/answer';
import { useLang } from '../lib/lang';
import { Waiting } from '../parts/States';
import { About, Missing, Status } from './Parts';
import { readable, stampOf, type Conversation } from './support';
import { CONTACT_COPY } from './words/contact';
import { SUPPORT_ERRORS } from './words/errors';

type Props = {
  items: Conversation[] | null; unread: number; failed: boolean; error?: unknown; open: number | null;
  onOpen: (id: number) => void; onNew: () => void; onRetry: () => void;
};
export function Conversations({ items, unread, failed, error, open, onOpen, onNew, onRetry }: Props) {
  const { lang } = useLang();
  const words = CONTACT_COPY[lang];
  return (
    <section className="ct-list" aria-labelledby="ct-list">
      <div className="ct-list-head">
        <h2 id="ct-list" tabIndex={-1}>{words.conversations}{unread > 0 && <> <bdi className="ct-count">{unread}</bdi></>}</h2>
        <button type="button" className="quiet" onClick={onNew}><Plus aria-hidden /> {words.newMessage}</button>
      </div>
      {failed && <Missing title={words.listError} why={errorText(error, lang, SUPPORT_ERRORS.list)} onRetry={onRetry} />}
      {items?.length ? <ul className="ct-rows">{items.map((one) => <li key={one.id}><Row conversation={one} open={one.id === open} onOpen={onOpen} /></li>)}</ul>
        : items ? <div className="ct-none"><p><strong>{words.noConversations}</strong></p><p>{words.noConversationsBody}</p></div>
        : !failed && <Waiting text={words.loadingList} />}
    </section>
  );
}

function Row({ conversation, open, onOpen }: { conversation: Conversation; open: boolean; onOpen: (id: number) => void }) {
  const { lang } = useLang();
  const words = CONTACT_COPY[lang], { id, subject, last_message: last, last_message_at: at, unread_count: unread, linked_record: record } = conversation;
  return (
    <button type="button" className="ct-row" data-conversation={id} data-unread={unread > 0 || undefined} aria-current={open || undefined} onClick={() => onOpen(id)}>
      <span className="ct-row-top"><strong><bdi>{readable(subject)}</bdi></strong><time dateTime={at ?? undefined}>{stampOf(at, lang)}</time></span>
      {last && <span className="ct-row-last"><span>{last.sender_role === 'support_team' ? words.supportTeam : words.you}:</span> <bdi>{last.body ? readable(last.body) : last.attachments.length > 0 && words.imageMessage}</bdi></span>}
      <span className="ct-row-end"><Status of={conversation.status} />{record && <About record={record} />}{unread > 0 && <span className="ct-count"><span aria-hidden="true">{unread}</span><span className="sr">{unread} {words.unread}</span></span>}</span>
    </button>
  );
}
