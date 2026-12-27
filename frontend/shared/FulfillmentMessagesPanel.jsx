import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import ConversationBar from './ConversationBar.jsx';
import LoadFailure from './LoadFailure.jsx';
import TruncatedValue from './TruncatedValue.jsx';
import { BackToList, ConversationRow, Talk, TalkHead } from './messages/Conversation.jsx';
import { ReplyComposer } from './replyComposer/ReplyComposer.jsx';
import { fetchFulfillmentMessages, sendFulfillmentMessage } from './internalMessagingApi.mjs';
import { apiErrorMessage } from './apiErrorMessages.mjs';
import { holdsWords } from './searchText.mjs';
import { storeDisplayName } from './storeDisplayName.mjs';
import { useReplyDrafts } from './useReplyDrafts.js';
import Button from './ui/Button.jsx';
import EmptyList from './ui/EmptyList.jsx';
import EmptyState from './ui/EmptyState.jsx';

const sourceName = (thread, english) => storeDisplayName({ name: thread.source_store_name, kind: thread.source_store_kind }, english);

// Reloads the threads when a fulfillment task message arrives (#243). The event carries ids only:
// the reload goes through the API, which returns only the tasks this staff member may open. It also
// reloads on every (re)subscription, so a message sent while the socket was away is not missed:
// pusher-js resubscribes every channel on each `connected` (src/core/pusher.ts, `subscribeAll`).
function FulfillmentMessagesSubscriber({ broadcastChannelKey, useEcho, onChange }) {
  const callbackRef = useRef(onChange);

  useEffect(() => {
    callbackRef.current = onChange;
  }, [onChange]);

  const { channel } = useEcho(
    `fulfillment-messages.${broadcastChannelKey}`,
    '.fulfillment.message.sent',
    () => callbackRef.current(),
    [broadcastChannelKey],
  );

  useEffect(() => {
    const sub = typeof channel === 'function' ? channel()?.subscription : null;
    if (!sub || typeof sub.bind !== 'function') return undefined;
    const handleSubscribed = () => callbackRef.current();
    sub.bind('pusher:subscription_succeeded', handleSubscribed);
    return () => {
      if (typeof sub.unbind === 'function') sub.unbind('pusher:subscription_succeeded', handleSubscribed);
    };
  }, [channel, broadcastChannelKey]);

  return null;
}

export default function FulfillmentMessagesPanel({
  currentUserId,
  broadcastChannelKey = null,
  useEcho,
  english,
  openId: selectedAllocationId = null,
  onOpen,
  onNavigate,
  notify,
}) {
  const [threads, setThreads] = useState([]);
  const [search, setSearch] = useState('');
  const { body, setBody, clear: clearReply, edited: replyEdited } = useReplyDrafts(selectedAllocationId);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  const loadThreads = useCallback(async (signal) => {
    try {
      const data = await fetchFulfillmentMessages({ signal });
      if (signal?.aborted) return;
      setThreads(data.threads ?? []);
      setError(null);
    } catch (err) {
      if (!signal?.aborted) setError(err);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  // The newest load wins: a realtime reload aborts the one still in flight.
  const loadAbortRef = useRef(null);
  const reloadThreads = useCallback(() => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    void loadThreads(controller.signal);
  }, [loadThreads]);

  useEffect(() => {
    reloadThreads();
    return () => loadAbortRef.current?.abort();
  }, [reloadThreads]);

  const filteredThreads = useMemo(() => {
    return search.trim() ? threads.filter((t) => holdsWords([t.order_number, t.product_name, sourceName(t, english)], search)) : threads;
  }, [threads, search, english]);

  const activeThread = useMemo(
    () => threads.find((t) => t.allocation_id === selectedAllocationId) ?? null,
    [threads, selectedAllocationId],
  );

  async function handleSend(event) {
    event.preventDefault();
    if (!selectedAllocationId || !body.trim() || sending) return;
    setSending(true);
    try {
      const data = await sendFulfillmentMessage(selectedAllocationId, body);
      if (data.thread) {
        setThreads((prev) => prev.map((t) => (t.allocation_id === data.thread.allocation_id ? data.thread : t)));
      }
      clearReply();
    } catch (err) {
      // A failed send is an operation error: the app's toast through `notify` (#243, owner decisions 17.3 and Q52).
      notify({ message: err?.message || (english ? 'Failed to send fulfillment message.' : 'تعذّر إرسال رسالة التجهيز.'), type: 'error' });
    } finally {
      setSending(false);
    }
  }

  const backLabel = english ? 'Back to tasks' : 'العودة إلى المهام';
  const isOwn = (message) => Number(message.sender_user_id) === Number(currentUserId);
  const groups = [
    { key: 'written', title: english ? 'With messages' : 'فيها رسائل', items: filteredThreads.filter((thread) => thread.messages?.length) },
    { key: 'silent', title: english ? 'Open, no messages yet' : 'مفتوحة بلا رسائل', items: filteredThreads.filter((thread) => !thread.messages?.length) },
  ].filter((group) => group.items.length);

  return (
    <>
      {useEcho && broadcastChannelKey ? (
        <FulfillmentMessagesSubscriber
          broadcastChannelKey={broadcastChannelKey}
          useEcho={useEcho}
          onChange={reloadThreads}
        />
      ) : null}
      <div className="im-layout" data-mobile-view={selectedAllocationId ? 'thread' : 'list'} data-edited={replyEdited}>
        <section className="im-sidebar" aria-label={english ? 'Fulfillment task messages' : 'رسائل مهام التجهيز'}>
          <ConversationBar
            search={search}
            onSearch={setSearch}
            placeholder={english ? 'Search fulfillment tasks…' : 'بحث في مهام التجهيز…'}
            searchLabel={english ? 'Search fulfillment tasks' : 'بحث في مهام التجهيز'}
          />
          <div className="im-conv-list">
            {error ? (
              <LoadFailure
                inPanel
                compact
                title={english ? 'Could not load the fulfillment messages' : 'تعذّر تحميل رسائل التجهيز'}
                cause={apiErrorMessage(error, { lang: english ? 'en' : 'ar' })}
                onRetry={() => { setLoading(true); reloadThreads(); }}
                retrying={loading}
              />
            ) : null}
            {groups.map((group) => (
              <section key={group.key} className="im-group" aria-label={group.title}>
                <h2 className="im-group-head">
                  <span>{group.title}</span>
                  <span className="im-group-count">{group.items.length}</span>
                </h2>
                <div role="list">
                  {group.items.map((thread) => {
                    const last = thread.messages?.at(-1);
                    return (
                      <ConversationRow
                        key={thread.allocation_id}
                        english={english}
                        name={<TruncatedValue>{thread.product_name}</TruncatedValue>}
                        second={<TruncatedValue><bdi dir="ltr">{thread.order_number}</bdi> · <bdi>{sourceName(thread, english)}</bdi> · <bdi dir="ltr">×{thread.quantity}</bdi></TruncatedValue>}
                        at={thread.last_message_at}
                        last={last}
                        speaker={last ? (isOwn(last) ? (english ? 'You' : 'أنت') : <bdi>{last.sender_name}</bdi>) : null}
                        open={selectedAllocationId === thread.allocation_id}
                        onOpen={() => onOpen(thread.allocation_id)}
                      />
                    );
                  })}
                </div>
              </section>
            ))}
            {groups.length || error ? null : loading ? (
              <p className="im-talk-note" role="status">{english ? 'Loading fulfillment tasks…' : 'جارٍ تحميل مهام التجهيز…'}</p>
            ) : (
              <EmptyList
                icon={MessageSquare}
                english={english}
                filtered={Boolean(search.trim())}
                noMatch={english ? 'No tasks match your search' : 'لا توجد مهام مطابقة للبحث'}
                onClear={() => setSearch('')}
                none={english ? 'No fulfillment task messages' : 'لا توجد رسائل مهام تجهيز'}
                hint={english ? 'The open tasks appear here, with what is written on their cards.' : 'تظهر هنا المهام المفتوحة وما يُكتب على بطاقاتها.'}
              />
            )}
          </div>
        </section>

        <div className="im-thread-panel">
          {!activeThread ? (
            <>
              {selectedAllocationId ? <BackToList english={english} onClick={() => onOpen(null)} label={backLabel} /> : null}
              {loading || error ? null : <EmptyState icon={MessageSquare} title={english ? 'Select a task to read its messages' : 'اختر مهمة لعرض رسائلها'} />}
            </>
          ) : (
            <>
              <TalkHead
                english={english}
                title={<bdi>{activeThread.product_name}</bdi>}
                meta={<span><bdi dir="ltr">{activeThread.order_number}</bdi> · <bdi>{sourceName(activeThread, english)}</bdi> · <bdi dir="ltr">×{activeThread.quantity}</bdi></span>}
                back={() => onOpen(null)}
                backLabel={backLabel}
              >
                <Button variant="outline" size="sm" onClick={() => onNavigate(activeThread.target_page, {
                  orderId: activeThread.order_id,
                  allocationId: activeThread.allocation_id,
                })}>
                  {english ? 'Open task card' : 'فتح بطاقة المهمة'}
                </Button>
              </TalkHead>
              <Talk
                english={english}
                talk={activeThread.allocation_id}
                thread={{ messages: activeThread.messages ?? [], loading: false, error: null }}
                isOwn={isOwn}
                nameOf={(message) => message.sender_name || ''}
                none={english ? 'No messages on this fulfillment task yet.' : 'لا توجد رسائل على مهمة التجهيز بعد.'}
              />
              <ReplyComposer
                talk={activeThread.allocation_id}
                className="im-composer"
                english={english}
                body={body}
                onBodyChange={setBody}
                sending={sending}
                onSend={handleSend}
                labels={{
                  replyPlaceholder: english ? 'Write a fulfillment task note…' : 'اكتب ملاحظة لمهمة التجهيز…',
                  replyLabel: english ? 'Fulfillment message text' : 'نص رسالة التجهيز',
                }}
              />
            </>
          )}
        </div>
      </div>
    </>
  );
}
