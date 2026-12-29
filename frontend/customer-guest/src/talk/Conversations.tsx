import { toLatinDigits } from '@shared/toLatinDigits.mjs';
import { Clock, Hammer, MessageCircle, Package, Search, Star, Undo2 } from 'lucide-react';
import { useState } from 'react';
import type { ConversationFacts, Support } from '../contact/useContact';
import { useLang } from '../lib/lang';

const KINDS = { order: Package, return_request: Undo2, special_order: Hammer, product_review: Star, store_rating: Star, none: MessageCircle };
/** What a conversation is about, seen before it is read. */
export function Kind({ of }: { of: ConversationFacts['kind'] }) {
  const Sign = KINDS[of ?? 'none'] ?? MessageCircle;
  return <i className="tk-kind" aria-hidden><Sign /></i>;
}

/** Letters as people type them in a search: without their marks, and one alef for all. */
const typed = (text: string) => toLatinDigits(text).normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase().trim();

/** All conversations, the last active first. The one that is open is marked, what is new is said in words, and the search looks into their names and newest messages. */
export function Conversations({ support, all }: { support: Support; all: ConversationFacts[] }) {
  const { t } = useLang();
  const [sought, setSought] = useState(''), wanted = typed(sought), opened = support.open?.conversation.id;
  const found = wanted ? all.filter(({ name, about, last }) => typed(`${name} ${about ?? ''} ${last?.text ?? ''}`).includes(wanted)) : all;
  return (
    <>
      {all.length > 1 && (
        <label className="tk-seek">
          <Search aria-hidden /><span className="sr">{t('ابحث في محادثاتك', 'Search your conversations')}</span>
          <input type="search" autoComplete="off" placeholder={t('ابحث في محادثاتك', 'Search your conversations')} value={sought} dir={sought ? 'auto' : undefined} onChange={(event) => setSought(event.target.value)} />
        </label>
      )}
      {found.length === 0 && <p role="status">{t('لا توجد محادثة بهذه الكلمات.', 'No conversation has these words.')}</p>}
      <ul>
        {found.map(({ id, name, about, kind, last, lastActive, closed, status, unread, unreadText }) => {
          const here = id === opened, fresh = unread > 0 && !here, waits = !closed && last?.by === 'customer', more = about !== name && about;
          return (
            <li key={id}>
              <button type="button" ref={support.place(`open:${id}`)} onClick={() => support.openConversation(id)} aria-current={here || undefined} data-fresh={fresh || undefined}>
                <Kind of={kind} />
                <strong><bdi>{name}</bdi></strong>
                {lastActive && <time dateTime={lastActive.iso}>{lastActive.text}</time>}
                {last && <span className="tk-said"><span>{last.who}:</span> <bdi>{last.text}</bdi></span>}
                {(more || fresh || closed || waits) && (
                  <span className="tk-foot">
                    {more && <bdi>{more}</bdi>}
                    {fresh ? <b>{unreadText}</b> : closed ? <span>{status}</span> : waits && <span><Clock aria-hidden /> {t('بانتظار الردّ', 'Waiting for the answer')}</span>}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
