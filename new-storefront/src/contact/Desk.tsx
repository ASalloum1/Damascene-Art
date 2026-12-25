import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLang } from '../lib/lang';
import { connectRealtime } from '../lib/realtime';
import type { User } from '../lib/session';
import { PageHead, Waiting } from '../parts/States';
import { Conversations } from './Conversations';
import { NewMessage } from './NewMessage';
import { Ways } from './Parts';
import type { Conversation } from './support';
import { Thread } from './Thread';
import { useConversations } from './useConversations';
import { useMessage } from './useMessage';
import { CONTACT_COPY } from './words/contact';

const LiveList = lazy(() => import('./Live').then((live) => ({ default: live.LiveList })));
const Connection = lazy(() => import('./Live').then((live) => ({ default: live.Connection })));

/** `list`: nothing is chosen. A wide page shows a new message beside the list, a phone the list alone. `asked`: a custom order was asked for, and the list will say whether it has a conversation. */
type Place = { at: 'list' | 'new' | 'asked' } | { at: 'open'; id: number; sent: boolean };

type Props = { user: User; product: number | null; request: number | null };
/** The customer's conversations beside the open one, or beside a new message. */
export function Desk({ user, product, request }: Props) {
  const { lang } = useLang();
  const [place, setPlace] = useState<Place>({ at: request ? 'asked' : product ? 'new' : 'list' });
  const [turn, setTurn] = useState(0);
  const [live, setLive] = useState(false);
  const list = useRef<HTMLDivElement>(null), main = useRef<HTMLDivElement>(null);
  const { items, unread, failed, error, again, retry, put, read } = useConversations((first) => setPlace((now) => {
    if (now.at !== 'asked') return now;
    const known = first?.find(({ linked_record: record }) => record?.type === 'special_order' && record.id === request);
    return known ? { at: 'open', id: known.id, sent: false } : { at: 'new' };
  }));
  const writing = useMessage({ product, request });
  const open = place.at === 'open' ? items?.find(({ id }) => id === place.id) : undefined;
  const openId = open?.id ?? null;

  const { id: customer, broadcast_channel_key: key = null } = user, channel = live ? key : null;
  useEffect(() => {
    if (!key) return;
    let here = true;
    connectRealtime(customer).then(() => { if (here) setLive(true); }, (reason: unknown) => console.error('Contact.connect: no live connection, the page still asks when it is opened again', reason));
    return () => { here = false; };
  }, [customer, key]);

  const catchUp = useCallback(() => { again(); setTurn((now) => now + 1); }, [again]);
  useEffect(() => {
    const seen = () => { if (document.visibilityState === 'visible') catchUp(); };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [catchUp]);
  const changed = (id: number) => { if (id === openId) catchUp(); else again(); };
  const wasRead = useCallback((id: number, left: number) => { read(id, left); again(); }, [read, again]);

  // The keyboard goes with the eye: to what was opened, or back to where it was opened from. The answer of a request
  // does not count as a press, so React would draw later than the next frame: it is told to draw now.
  const show = (change: () => void, focus: () => HTMLElement | null | undefined, only: 'always' | 'phone' = 'always') => {
    flushSync(change);
    if (only === 'always' || matchMedia('(max-width: 900px)').matches) focus()?.focus();
    else focus()?.scrollIntoView({ block: 'nearest' });
  };
  const heading = () => main.current?.querySelector('h2');
  const startNew = () => show(() => setPlace({ at: 'new' }), heading);
  const openOne = (id: number) => show(() => setPlace({ at: 'open', id, sent: false }), heading, 'phone');
  const sent = (conversation: Conversation) => show(() => { put(conversation); again(); setPlace({ at: 'open', id: conversation.id, sent: true }); }, heading);
  const back = () => { const from = openId; show(() => setPlace({ at: 'list' }), () => list.current?.querySelector<HTMLElement>(from ? `[data-conversation='${from}']` : 'h2')); };

  // A phone shows the list first, unless it is empty or something was opened.
  const onMain = openId !== null || place.at === 'new' || (items?.length === 0 && !failed);
  return (
    <>
      <PageHead title={CONTACT_COPY[lang].title} side={channel && <Suspense fallback={null}><LiveList channel={channel} onChange={changed} onMissed={catchUp} /><Connection onBack={catchUp} /></Suspense>}>{CONTACT_COPY[lang].lead}</PageHead>
      <div className="ct-desk" data-phone={onMain ? 'main' : 'list'}>
        <div ref={list} className="ct-side"><Conversations items={items} unread={unread - (open?.unread_count ?? 0)} failed={failed} error={error} open={openId} onOpen={openOne} onNew={startNew} onRetry={retry} /></div>
        <div ref={main} className="ct-main">
          {open ? <Thread key={open.id} conversation={open} turn={turn} sent={place.at === 'open' && place.sent} channel={channel} onConversation={put} onRead={wasRead} onChanged={again} onMissed={catchUp} onBack={back} />
            : place.at === 'asked' || (place.at === 'open' && !items) ? <Waiting />
            : <NewMessage writing={writing} request={request} onSent={sent} onBack={items?.length || failed ? back : null} />}
        </div>
        <Ways className="ct-ways-desk" />
      </div>
    </>
  );
}
